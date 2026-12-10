import React, { useState, useEffect, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useRoom } from "../context/RoomContext";
import { useAuth } from "../context/AuthContext";
import { useSocket } from "../context/SocketContext";
import CreateRoomForm from "../components/room/CreateRoomForm";
import JoinRoomForm from "../components/room/JoinRoomForm";
import RoomLobby from "../components/room/RoomLobby";
import ConfirmDialog from "../components/common/ConfirmDialog";
import TradingRule from "../components/room/TradingRule";
import AuctionBoard from "../components/auction/AuctionBoard";
import AuctionIsland from "../components/auction/AuctionIsland";
import ThemeToggle from "../components/common/ThemeToggle";
import { useMyTeam } from "../hooks/useMyTeam";
import { useTeamTheme } from "../hooks/useTeamTheme";
import { useTrades } from "../hooks/useTrades";
import RulesTab from "./RulesTab";
import CopyRoom from "../components/common/CopyRoom";
import Gavel from "../components/auction/Gavel";
import TradesPanel from "../components/teams/TradesPanel";
import PageBand, { TABLE_HEAD } from "../components/common/PageBand";
import TeamsGrid from "../components/teams/TeamsGrid";
import TradeToasts from "../components/teams/TradeToasts";
import PlayerStatsModal from "../components/players/PlayerStatsModal";
import RankingsTab from "./RankingsTab";
import SiteTour from "../components/common/SiteTour";
import RatingFilters, { activeRatingFilters, meetsRatingFilters } from "../components/players/RatingFilters";
import api from "../services/api";
import { useRatingsHidden } from "../hooks/useRatingsHidden";
import { downloadSquadsPdf } from "../utils/squadsPdf";
import { participatingTeams } from "../utils/participatingTeams";
import { STATUS_COLOR, ROLES, ROLE_STYLE, getDisplayStatus, isOverseasPlayer } from "../utils/playerDisplay";

const STATUS_OPTIONS = [
  ["available", "Available"], ["sold", "Sold"], ["unsold", "Unsold"], ["in-auction", "In auction"],
];

// Lower case without accents or punctuation, so "ms dhoni" finds "M.S. Dhoni".
const plainText = (text) => String(text ?? "")
  .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
  .toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const searchWords = (query) => plainText(query).split(" ").filter(Boolean);
// Every typed word must appear in the name or the owning team.
const matchesSearch = (player, words) => {
  const name = plainText(player.name);
  const text = `${name} ${name.replace(/ /g, "")} ${plainText(player.team?.shortName)}`;
  return words.every((word) => text.includes(word));
};

// As many rows as fill the screen below the headings and above the page buttons.
const rowsThatFit = () => Math.max(10, Math.floor((window.innerHeight - 305) / 49));

// Bowlers are split into fast and spin here.
const FILTER_ROLES = ROLES.flatMap((r) => (r === "Bowler" ? ["Fast Bowler", "Spin Bowler"] : [r]));

const matchesRole = (p, role) => !role
  || (role === "Fast Bowler" ? p.role === "Bowler" && p.bowlerType === "pace"
    : role === "Spin Bowler" ? p.role === "Bowler" && p.bowlerType === "spin" : p.role === role);

function PlayersTab({ active }) {
  const { socket } = useSocket();
  const { room } = useRoom();
  const [players, setPlayers] = useState([]);
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [origin, setOrigin] = useState(""); // "" | "indian" | "foreign"
  const [auctionSetName, setAuctionSetName] = useState("");
  const [setOptions, setSetOptions] = useState([]);
  const [ratingMins, setRatingMins] = useState({});
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(null);
  const [loadingPlayer, setLoadingPlayer] = useState(false);

  // Rating filters differ by role, so start afresh when it changes
  useEffect(() => {
    setRatingMins({});
  }, [role]);

  // Set names come from the room's players, so a new seed needs no code change.
  useEffect(() => {
    setAuctionSetName("");
    setSetOptions([]);
    if (!room?.code) return;
    api
      .get("/players/sets", { params: { roomCode: room.code } })
      .then((r) => setSetOptions(r.data))
      .catch(console.error);
  }, [room?.code]);

  // The list is large, so it is fetched only while this tab is on screen.
  // Anything that happens meanwhile marks it out of date.
  const [version, setVersion] = useState(0);
  const loaded = React.useRef("");
  const latest = React.useRef(0);

  const [loadState, setLoadState] = useState("loading"); // loading | ready | failed

  useEffect(() => {
    if (!socket) return undefined;
    // A busy auction sends many events; the list is only refetched once they settle.
    let wait;
    const changed = () => { clearTimeout(wait); wait = setTimeout(() => setVersion((v) => v + 1), 600); };
    const events = [
      "auction:nextPlayer", "auction:sold", "auction:unsold", "auction:status",
      "auction:completed", "trade:updated", "settings:ratings-updated", "connect",
    ];
    events.forEach((event) => socket.on(event, changed));
    return () => { clearTimeout(wait); events.forEach((event) => socket.off(event, changed)); };
  }, [socket]);

  useEffect(() => {
    if (!active || !room?.code) return undefined;
    const wanted = `${room.code}:${version}`;
    if (loaded.current === wanted) return undefined;
    loaded.current = wanted;
    latest.current += 1;
    const request = latest.current;
    let retry;
    let finished = false;
    setLoadState((state) => (state === "ready" ? "ready" : "loading"));
    // The full list is needed, so a failed request is tried again, not left half done.
    const fetchAll = (attempt) => {
      api
        .get("/players", { params: { roomCode: room.code } })
        .then((r) => {
          if (request !== latest.current) return;
          finished = true;
          setPlayers(r.data);
          setLoadState("ready");
        })
        .catch((err) => {
          if (request !== latest.current) return;
          console.error(err);
          if (attempt < 4) {
            retry = setTimeout(() => fetchAll(attempt + 1), 1200 * (attempt + 1));
          } else {
            finished = true;
            loaded.current = "";
            setLoadState("failed");
          }
        });
    };
    fetchAll(0);
    return () => {
      clearTimeout(retry);
      if (!finished) loaded.current = ""; // leaving mid-way: load again on return
    };
  }, [active, room?.code, version]);

  const reload = () => { loaded.current = ""; setVersion((v) => v + 1); };
  const emptyText = loadState === "loading" && players.length === 0 ? "Loading players…"
    : loadState === "failed" && players.length === 0 ? "Could not load the players"
    : "No players found";

  const ratingsHidden = useRatingsHidden();
  const ratingRole = role === "Fast Bowler" || role === "Spin Bowler" ? "Bowler" : role; // both use the bowler's ratings
  const ratingFilters = ratingsHidden ? [] : activeRatingFilters(ratingRole, ratingMins);

  // Everything except the status choice, so each status can show its count.
  const matching = useMemo(() => {
    const minimums = ratingsHidden ? [] : activeRatingFilters(ratingRole, ratingMins);
    const words = searchWords(search);
    return players.filter((p) =>
      matchesRole(p, role)
      && (!auctionSetName || p.auctionSetName === auctionSetName)
      && (!origin || (origin === "foreign") === isOverseasPlayer(p))
      && matchesSearch(p, words)
      && meetsRatingFilters(p, minimums));
  }, [players, role, origin, auctionSetName, ratingMins, search, ratingsHidden]);

  // With a role chosen, offer only the sets that have such players: that role's own
  // sets and the mixed (marquee) ones.
  const roleSets = useMemo(() => {
    if (!role) return setOptions;
    const names = new Set(players.filter((p) => matchesRole(p, role)).map((p) => p.auctionSetName));
    return setOptions.filter((name) => names.has(name));
  }, [players, role, setOptions]);

  const filtered = useMemo(
    () => (status ? matching.filter((p) => p.status === status) : matching),
    [matching, status],
  );
  const statusCounts = useMemo(
    () => matching.reduce((counts, p) => ({ ...counts, [p.status]: (counts[p.status] ?? 0) + 1 }), {}),
    [matching],
  );

  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(rowsThatFit);
  useEffect(() => {
    const resized = () => setPageSize(rowsThatFit());
    window.addEventListener("resize", resized);
    return () => window.removeEventListener("resize", resized);
  }, []);
  useEffect(() => { setPage(0); }, [role, status, origin, auctionSetName, search, ratingMins]);
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages - 1);
  const shown = filtered.slice(current * pageSize, (current + 1) * pageSize);

  const openPlayer = async (id) => {
    setLoadingPlayer(true);
    try {
      const { data } = await api.get(`/players/${id}`, { params: room?.code ? { roomCode: room.code } : {} });
      setSelected(data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingPlayer(false);
    }
  };

  return (
    <>
    <PageBand title="Players">{players.length} in the pool · Room {room?.code}</PageBand>
    <div className="page-width p-3 md:px-6 md:py-4">
      {selected && (
        <PlayerStatsModal player={selected} onClose={() => setSelected(null)} />
      )}
      {loadingPlayer && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/60">
          <svg className="h-8 w-8 animate-spin text-neon" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8H4z" />
          </svg>
        </div>
      )}

      <div className="flex flex-wrap items-stretch gap-2 mb-3">
        {/* Search */}
        <div className="flex min-h-[44px] flex-[1_1_200px] items-center gap-2 bg-surface border-2 border-white px-3">
          <svg className="h-4 w-4 text-white/30 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-4.35-4.35M17 11A6 6 0 1 1 5 11a6 6 0 0 1 12 0z" />
          </svg>
          <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name or team…"
            className="bg-transparent text-white text-sm outline-none flex-1 min-w-0 placeholder-white/40" />
          {search && (
            <button onClick={() => setSearch("")} className="text-white/30 hover:text-white ml-1">
              <svg className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        <div role="group" aria-label="Role" className="flex flex-wrap gap-2">
          {["", ...FILTER_ROLES].map((r) => (
            <button key={r || "all"} type="button" onClick={() => { setRole(r); setAuctionSetName(""); }} aria-pressed={role === r}
              className={`h-11 border-2 border-white px-3.5 text-sm font-extrabold ${role === r && !r ? "bg-neon text-black" : "bg-surface text-white"}`}
              style={role === r && r ? ROLE_STYLE[r === "Fast Bowler" || r === "Spin Bowler" ? "Bowler" : r] : undefined}>
              {r || "All"}
            </button>
          ))}
        </div>

        <div role="group" aria-label="Indian or foreign" className="flex gap-2">
          {[["", "All"], ["indian", "Indian"], ["foreign", "Foreign"]].map(([value, label]) => (
            <button key={value || "any"} type="button" onClick={() => setOrigin(value)} aria-pressed={origin === value}
              className={`h-11 border-2 border-white px-3.5 text-sm font-extrabold ${origin === value ? "bg-neon text-black" : "bg-surface text-white"}`}>
              {label}
            </button>
          ))}
        </div>

        <select value={status} onChange={(e) => setStatus(e.target.value)}
          className="h-11 bg-surface border-2 border-white text-white px-3 text-sm font-semibold">
          <option value="">All Status ({matching.length})</option>
          {STATUS_OPTIONS.map(([value, label]) => (
            <option key={value} value={value}>{label} ({statusCounts[value] ?? 0})</option>
          ))}
        </select>

        <select value={auctionSetName} onChange={(e) => setAuctionSetName(e.target.value)}
          className="h-11 bg-surface border-2 border-white text-white px-3 text-sm font-semibold">
          <option value="">All Sets</option>
          {roleSets.map(s => <option key={s} value={s}>{s}</option>)}
        </select>

        {(role || status || origin || auctionSetName || search || ratingFilters.length > 0) && (
          <button onClick={() => { setRole(""); setStatus(""); setOrigin(""); setAuctionSetName(""); setRatingMins({}); setSearch(""); }}
            className="btn-ink text-xs px-3 py-2">
            Clear filters
          </button>
        )}
      </div>

      {role && !ratingsHidden && (
        <div className="mb-4">
          <RatingFilters role={ratingRole} mins={ratingMins} onChange={setRatingMins} />
        </div>
      )}

      {ratingFilters.length > 0 && (
        <p className="mb-3 text-xs font-semibold text-white">
          {ratingFilters.map((f) => `${f.label} ≥ ${f.min}`).join(" · ")}
        </p>
      )}

      {/* Phone list */}
      <ul className="md:hidden panel divide-y divide-white/[0.1]">
        {shown.map(p => {
          const displayStatus = getDisplayStatus(p);
          return (
            <li key={p._id} style={{ borderLeft: `8px solid ${ROLE_STYLE[p.role]?.background}` }}>
              <button onClick={() => openPlayer(p._id)}
                className="w-full flex items-center justify-between gap-3 px-3 py-3 text-left active:bg-white/[0.05]">
                <span className="min-w-0">
                  <span className="font-bebas block truncate text-xl uppercase leading-tight text-white">{p.name}</span>
                  <span className="block truncate text-xs text-white/40">
                    {p.role} · {p.nationality}
                  </span>
                  {ratingFilters.length > 0 && (
                    <span className="block text-xs text-blue-300">
                      {ratingFilters.map((f) => `${f.label} ${f.value(p)}`).join(" · ")}
                    </span>
                  )}
                </span>
                <span className="flex-shrink-0 text-right">
                  <span className={`block text-xs font-semibold capitalize ${STATUS_COLOR[displayStatus] || "text-white/30"}`}>
                    {displayStatus}{p.team?.shortName ? ` · ${p.team.shortName}` : ""}
                  </span>
                  <span className="block text-xs text-white/40 tabular-nums">
                    {p.soldPrice ? `₹${p.soldPrice} Cr` : `Base ₹${p.basePrice} Cr`}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
        {filtered.length === 0 && <li className="py-10 text-center text-base text-white/60">{emptyText}</li>}
      </ul>

      <div className="hidden md:block overflow-x-auto panel">
        <table className="w-full text-sm tabular-nums">
          <thead>
            <tr className="text-xs" style={TABLE_HEAD}>
              <th className="text-left py-2.5 px-4 font-semibold">Player</th>
              <th className="text-left py-2.5 px-4 font-semibold">Set</th>
              <th className="text-left py-2.5 px-4 font-semibold">Role</th>
              <th className="text-left py-2.5 px-4 font-semibold">Nationality</th>
              <th className="text-right py-2.5 px-4 font-semibold">Base (Cr)</th>
              <th className="text-right py-2.5 px-4 font-semibold">Sold (Cr)</th>
              {ratingFilters.map((f) => (
                <th key={f.key} className="text-right py-2.5 px-4 font-semibold whitespace-nowrap">{f.label}</th>
              ))}
              <th className="text-left py-2.5 px-4 font-semibold">Team</th>
              <th className="text-left py-2.5 px-4 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody>
            {shown.map(p => {
              const displayStatus = getDisplayStatus(p);
              return (
                <tr key={p._id} onClick={() => openPlayer(p._id)}
                  className="border-b border-white/[0.16] hover:bg-white/[0.06] transition cursor-pointer">
                  <td className="py-1.5 px-4" style={{ borderLeft: `8px solid ${ROLE_STYLE[p.role]?.background}` }}>
                    <button type="button" className="font-bebas text-left text-[22px] uppercase leading-tight text-white">{p.name}</button>
                  </td>
                  <td className="py-2.5 px-4 text-white">{p.auctionSetName || "—"}</td>
                  <td className="py-1.5 px-4">
                    <span className="inline-block min-w-[108px] px-2 py-0.5 text-center text-xs font-extrabold" style={ROLE_STYLE[p.role]}>{p.role}</span>
                  </td>
                  <td className="py-2.5 px-4 text-white">{p.nationality}</td>
                  <td className="py-2.5 px-4 text-right font-black text-white">₹{p.basePrice}</td>
                  <td className="py-2.5 px-4 text-right text-neon font-semibold">{p.soldPrice ? `₹${p.soldPrice}` : "—"}</td>
                  {ratingFilters.map((f) => (
                    <td key={f.key} className="py-2.5 px-4 text-right font-semibold text-blue-300">
                      {f.value(p)}/10
                    </td>
                  ))}
                  <td className="py-2.5 px-4 text-white/50">{p.team?.shortName || "—"}</td>
                  <td className={`py-2.5 px-4 font-semibold capitalize ${STATUS_COLOR[displayStatus] || "text-white/30"}`}>
                    {displayStatus}
                  </td>
                </tr>
              );
            })}
            {filtered.length === 0 && (
              <tr>
                <td colSpan={8 + ratingFilters.length} className="py-10 text-center text-base text-white/60">{emptyText}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <p aria-live="polite" className="text-sm font-bold text-white">
          {filtered.length
            ? `Showing ${current * pageSize + 1}–${current * pageSize + shown.length} of ${filtered.length}`
            : emptyText}
          {loadState === "failed" && (
            <button type="button" onClick={reload} className="ml-3 border-2 border-white px-3 py-1 text-sm font-extrabold">Try again</button>
          )}
        </p>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setPage(current - 1)} disabled={current === 0}
            className="h-11 border-2 border-white bg-surface px-4 text-sm font-extrabold text-white disabled:opacity-40">Previous</button>
          <span className="px-1 text-sm font-extrabold text-white">Page {current + 1} of {pages}</span>
          <button type="button" onClick={() => setPage(current + 1)} disabled={current >= pages - 1}
            className="h-11 border-2 border-white bg-neon px-4 text-sm font-extrabold text-black disabled:opacity-40">Next</button>
        </div>
      </div>
    </div>
    </>
  );
}

// Available to everyone in the room. Fetches the squads again so the file is current.
function DownloadSquadsButton() {
  const { room, teamAssignments } = useRoom();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const download = async () => {
    setBusy(true);
    setError("");
    try {
      const { data } = await api.get("/teams", { params: { roomCode: room.code } });
      const owners = Object.fromEntries(
        Object.values(teamAssignments ?? {}).map((a) => [String(a.teamId), a.claimedBy]),
      );
      await downloadSquadsPdf({ teams: participatingTeams(data, teamAssignments), roomCode: room.code, owners });
    } catch (err) {
      console.error(err);
      setError("Could not create the PDF. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col items-stretch sm:items-end gap-1">
      <button type="button" onClick={download} disabled={busy || !room?.code}
        className="inline-flex items-center justify-center gap-2 rounded-xl bg-neon px-4 py-2.5 text-sm font-bold text-black transition hover:brightness-110 disabled:opacity-50 disabled:cursor-wait">
        <svg className="h-4 w-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2}
            d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4" />
        </svg>
        {busy ? "Preparing PDF…" : "Download squads (PDF)"}
      </button>
      {error && <p className="text-xs text-bid-red">{error}</p>}
    </div>
  );
}

function TeamsTab({ trades = false, trading, onRankings }) {
  const { user } = useAuth();
  const { teamAssignments, room } = useRoom();
  const { allTeams, loading } = useMyTeam();

  const myTeamId = user ? (teamAssignments?.[user.id]?.teamId ?? null) : null;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <p className="text-white/60">Loading teams…</p>
      </div>
    );
  }

  if (trades) {
    return (
      <div>
        <PageBand title="Trades">Swap players with other owners · Room {room?.code}</PageBand>
        <div className="page-width p-3 md:px-6 md:py-4">
          <TradesPanel trading={trading} teams={allTeams} myTeamId={myTeamId} onRankings={onRankings} />
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2 p-2 lg:h-full">
      <div className="flex flex-shrink-0 items-center justify-between gap-3">
        <h2 className="font-bebas text-3xl leading-none text-white">Teams</h2>
        <DownloadSquadsButton />
      </div>

      <div className="min-h-0 flex-1">
      <TeamsGrid teams={allTeams} myTeamId={myTeamId} teamAssignments={teamAssignments} />
      </div>
    </div>
  );
}

function SettingsTab() {
  const { room, transferHost, deleteRoom } = useRoom();
  const { socket } = useSocket();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [auctionStatus, setAuctionStatus] = useState("waiting");
  const { user } = useAuth();
  const [timerDuration, setTimerDuration] = useState(10);
  const [timerSaved, setTimerSaved] = useState(false);
  const [selectedSocketId, setSelectedSocketId] = useState("");

  const mySocketId = socket?.id;
  const amHost = user?.id != null && room?.hostUserId === String(user.id);
  const showRatings = !!room?.showRatings;

  // Load current timer duration from session
  useEffect(() => {
    if (!room?.code) return;
    api
      .get("/auction/session", { params: { roomCode: room.code } })
      .then((r) => {
        if (r.data?.timerDuration) setTimerDuration(r.data.timerDuration);
        setAuctionStatus(r.data?.status ?? "waiting");
      })
      .catch(() => {});
  }, [room?.code]);

  // Keep timer in sync when host changes it
  useEffect(() => {
    if (!socket) return;
    const onTimerUpdated = ({ timerDuration: d }) => setTimerDuration(d);
    const onStatus = ({ status: next }) => setAuctionStatus(next);
    socket.on("settings:timer-updated", onTimerUpdated);
    socket.on("auction:status", onStatus);
    return () => { socket.off("settings:timer-updated", onTimerUpdated); socket.off("auction:status", onStatus); };
  }, [socket]);

  const saveTimer = () => {
    socket?.emit("settings:update-timer", { duration: timerDuration });
    setTimerSaved(true);
    setTimeout(() => setTimerSaved(false), 2000);
  };

  const handleTransferHost = () => {
    if (!selectedSocketId) return;
    transferHost(selectedSocketId);
    setSelectedSocketId("");
  };

  const otherUsers = room?.users.filter((u) => u.socketId !== mySocketId) || [];

  return (
    <>
    <PageBand title="Settings">{amHost ? "You are the host" : "Only the host can change these"}</PageBand>
    <div className="page-width grid gap-4 p-3 md:gap-6 md:p-6 lg:grid-cols-3">

      {/* Ratings */}
      <div className={`flex flex-col items-start justify-between gap-5 panel p-5 md:p-7 ${amHost ? "" : "opacity-60"}`}>
        <div>
          <h3 className="section-title !text-3xl mb-2">Show ratings</h3>
          <p className="text-white/70 text-lg">
            When off, players show only name, role, nationality, set and price. Machine ranking works either way.
          </p>
        </div>
        <button type="button" role="switch" aria-checked={showRatings} aria-label="Show ratings"
          disabled={!amHost}
          onClick={() => socket?.emit("settings:update-ratings", { show: !showRatings })}
          className={`relative h-10 w-[72px] flex-shrink-0 rounded-full transition disabled:cursor-not-allowed ${showRatings ? "bg-neon" : "bg-white/[0.15]"}`}>
          <span className={`absolute top-1 h-8 w-8 rounded-full bg-[#fff] shadow transition-all ${showRatings ? "left-9" : "left-1"}`} />
        </button>
      </div>

      {/* Timer */}
      <div className={`panel p-5 md:p-7 ${amHost ? "" : "opacity-40 pointer-events-none"}`}>
        <h3 className="section-title !text-3xl mb-2">Auction Timer</h3>
        <p className="text-white/70 text-lg mb-5">
          Initial bidding window duration when a player enters auction. Each bid extends the clock by 10 s regardless.
        </p>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <input type="range" min={5} max={120} step={5} value={timerDuration}
            onChange={(e) => setTimerDuration(Number(e.target.value))}
            className="basis-full sm:basis-0 sm:flex-1 accent-neon" />
          <div className="flex items-center gap-1 border-2 border-white px-3 py-2">
            <input type="number" min={5} max={120} step={1} value={timerDuration}
              onChange={(e) => setTimerDuration(Number(e.target.value))}
              className="bg-transparent text-white text-lg w-12 outline-none text-center tabular-nums" />
            <span className="text-white/60 text-lg">s</span>
          </div>
          <button onClick={saveTimer}
            className="bg-neon text-black font-extrabold h-12 px-6 text-lg hover:brightness-110 transition">
            {timerSaved ? "Saved!" : "Save"}
          </button>
        </div>
      </div>

      {/* Transfer Host */}
      <div className={`panel p-5 md:p-7 ${amHost ? "" : "opacity-40 pointer-events-none"}`}>
        <h3 className="section-title !text-3xl mb-2">Transfer Host</h3>
        <p className="text-white/70 text-lg mb-5">
          Hand off host controls to another user in the room. You will become a regular participant.
        </p>
        {otherUsers.length === 0 ? (
          <p className="text-white/60 text-lg py-2">No other users in the room.</p>
        ) : (
          <div className="flex items-center gap-3">
            <select value={selectedSocketId} onChange={(e) => setSelectedSocketId(e.target.value)}
              className="flex-1 bg-surface border-2 border-white text-white px-4 py-3 text-lg font-semibold">
              <option value="">Select user…</option>
              {otherUsers.map(u => <option key={u.socketId} value={u.socketId}>{u.username}</option>)}
            </select>
            <button onClick={handleTransferHost} disabled={!selectedSocketId}
              className="btn-ink px-5 py-3 text-lg disabled:opacity-40 disabled:cursor-not-allowed">
              Transfer
            </button>
          </div>
        )}
      </div>

      {/* When trading is allowed: everyone sees it, the host picks it before the auction */}
      <div className="panel p-5 md:p-7 lg:col-span-3">
        <TradingRule mode={room?.tradingMode} amHost={amHost} locked={auctionStatus !== "waiting"} />
      </div>

      {/* Delete the room: host only */}
      {amHost && (
        <div className="panel p-5 md:p-7 lg:col-span-3">
          <h3 className="section-title !text-3xl mb-2">Delete room</h3>
          <p className="text-white/70 text-lg mb-5">
            Removes this room for everyone, along with its teams, squads, trades and auction history. This cannot be undone.
          </p>
          <button type="button" onClick={() => setConfirmDelete(true)}
            className="h-12 border-2 border-[#fff] bg-[#C4220F] px-6 text-lg font-extrabold text-[#fff] hover:brightness-110">
            Delete room
          </button>
        </div>
      )}
    </div>
    <ConfirmDialog
      open={confirmDelete}
      title={`Delete room ${room?.code ?? ""}?`}
      message="Everyone in the room is sent out and all of its data is erased for good: teams, squads, trades and auction history. This cannot be undone."
      confirmLabel="Delete room"
      danger
      onConfirm={() => { setConfirmDelete(false); deleteRoom(); }}
      onCancel={() => setConfirmDelete(false)}
    />
    </>
  );
}

// Icon paths for the phone tab bar.
const TAB_ICONS = {
  Lobby:    "M3 11.5 12 4l9 7.5M5.5 10v10h13V10",
  Auction:  "m14 5 5 5m-7-3 5 5M11.5 8.500 6 14l4 4 5.500-5.500M4 21h10m-6.500-6.500L4 18",
  Teams:    "M16 19v-1.500a3.500 3.500 0 0 0-3.500-3.500h-5A3.500 3.500 0 0 0 4 17.500V19m6-8a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm10 8v-1.500a3.500 3.500 0 0 0-2.500-3.360M15 5.150a3 3 0 0 1 0 5.700",
  Trades:   "M4 8h15l-4-4m4 4-4 4M20 16H5l4-4m-4 4 4 4",
  Players:  "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 8c0-3.300 3.100-5.500 7-5.500s7 2.200 7 5.500",
  Rankings: "M5 20v-7h4v7m1 0V5h4v15m1 0v-10h4v10M3 20h18",
  Rules:    "M6 4h12v16H6zM9 8h6m-6 4h6m-6 4h3",
  Settings: "M4 7h10m4 0h2M4 17h4m4 0h8M16 5v4M10 15v4",
};

const TABS = [
  "Lobby",
  "Auction",
  "Teams",
  "Trades",
  "Players",
  "Rankings",
  "Rules",
  "Settings",
];

function InRoomLayout() {
  const { room, teamAssignments } = useRoom();
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [activeTab, setActiveTabRaw] = useState("Lobby");
  const touched = React.useRef(false); // true once the person has chosen a tab themselves
  const setActiveTab = React.useCallback((tab) => { touched.current = true; setActiveTabRaw(tab); }, []);
  // Tabs opened so far; they stay mounted, so their filters are kept.
  const visited = React.useRef(new Set()).current;
  visited.add(activeTab);

  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      Notification.requestPermission();
    }
  }, []);

  const myAssignment = user ? teamAssignments?.[user.id] : null;
  useTeamTheme(myAssignment?.color);
  const trading = useTrades(room?.code, myAssignment?.teamId);
  // Coming back (or refreshing) while the auction is on: land on the auction, not the lobby.
  useEffect(() => {
    if (!touched.current && trading.started && myAssignment) setActiveTabRaw("Auction");
  }, [trading.started, myAssignment]);
  // Offers waiting for my answer.
  const incoming = trading.open
    ? trading.trades.filter((t) => t.status === "pending"
        && String(t.toTeam?._id) === String(myAssignment?.teamId)).length
    : 0;

  return (
    <div className="h-full bg-obsidian overflow-hidden">
      <div className="team-bar fixed top-0 inset-x-0 z-40 h-[52px] bg-obsidian border-b-2 border-white">
        <div className="max-w-7xl mx-auto h-full px-2 sm:px-6 flex items-center gap-1 overflow-x-auto scrollbar-none">
          {TABS.map((tab) => (
            <button
              key={tab}
              data-tour={tab}
              onClick={() => setActiveTab(tab)}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`hidden md:block relative flex-shrink-0 self-stretch px-3 xl:px-4 font-bebas text-lg uppercase transition ${
                activeTab === tab
                  ? "bg-neon text-black"
                  : "text-white/75 hover:text-white"
              }`}
            >
              {tab}
              {tab === "Auction" && room && (
                <span className="absolute top-2 right-1 w-1.5 h-1.5 rounded-full bg-bid-red animate-live-blink" />
              )}
              {tab === "Trades" && incoming > 0 && (
                <span aria-label="Trade offer waiting" className="absolute top-2 right-1 w-2 h-2 rounded-full bg-bid-red" />
              )}
            </button>
          ))}

          <div className="flex-shrink-0 ml-2 flex items-center gap-2">
            <span className="hidden text-[12px] text-white/75 uppercase tracking-wider xl:inline">Room:</span>
            <span className="font-mono font-black text-white text-lg px-2 py-0.5 border-2 border-white">
              {room?.code}
            </span>
            <CopyRoom code={room?.code} />
          </div>

          <div className="flex-shrink-0 ml-auto pl-2 flex items-center gap-2">
            <ThemeToggle />
            <button onClick={() => { logout(); navigate('/login'); }}
              className="btn-ink px-2.5 py-1.5 text-base whitespace-nowrap">
              Sign out
            </button>
          </div>
        </div>
      </div>

      {/* All tabs are always mounted — hidden via CSS to preserve state across tab switches */}
      <div className="h-full pt-[52px] pb-tabbar overflow-hidden">
        <div className={`h-full overflow-y-auto ${activeTab === "Lobby" ? "" : "hidden"}`}>
          <div className="page-width px-3 py-3 md:py-5 lg:h-full">
            <RoomLobby />
          </div>
        </div>

        <div className={`h-full ${activeTab === "Auction" ? "" : "hidden"}`}>
          {myAssignment ? (
            <div className="h-full overflow-y-auto lg:overflow-hidden">
              <AuctionBoard onTrading={() => setActiveTab(trading.closed ? "Rankings" : "Trades")} tradingClosed={trading.closed} />
            </div>
          ) : (
            <div className="h-full overflow-y-auto">
              <div className="flex items-center justify-center min-h-[60vh]">
                <div className="panel p-10 text-center max-w-sm">
                  <h2 className="section-title mb-2">Pick a Team First</h2>
                  <p className="text-white/75 text-lg mb-6">
                    Go to the Lobby tab and select your team before joining the auction.
                  </p>
                  <button
                    onClick={() => setActiveTab("Lobby")}
                    className="bg-neon text-black font-bold px-6 py-2.5 rounded-xl hover:brightness-110 transition"
                  >
                    Go to Lobby
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        <div className={`h-full overflow-y-auto ${activeTab === "Teams" ? "" : "hidden"}`}>
          {visited.has("Teams") && <TeamsTab />}
        </div>

        <div className={`h-full overflow-y-auto ${activeTab === "Trades" ? "" : "hidden"}`}>
          {visited.has("Trades") && <TeamsTab trades trading={trading} onRankings={() => setActiveTab("Rankings")} />}
        </div>

        <div className={`h-full overflow-y-auto ${activeTab === "Players" ? "" : "hidden"}`}>
          {visited.has("Players") && <PlayersTab active={activeTab === "Players"} />}
        </div>

        <div className={`h-full overflow-y-auto ${activeTab === "Rankings" ? "" : "hidden"}`}>
          {visited.has("Rankings") && <RankingsTab />}
        </div>

        <div className={`h-full overflow-y-auto ${activeTab === "Rules" ? "" : "hidden"}`}>
          {visited.has("Rules") && <RulesTab />}
        </div>

        <div className={`h-full overflow-y-auto ${activeTab === "Settings" ? "" : "hidden"}`}>
          <SettingsTab />
        </div>
      </div>

      <AuctionIsland show={activeTab !== "Auction"} onOpen={() => setActiveTab("Auction")} />

      <TradeToasts />
      <SiteTour userId={user?.id} onGo={setActiveTab} />

      {/* Phone tab bar */}
      <nav className="team-bar md:hidden fixed bottom-0 inset-x-0 z-40 safe-bottom bg-surface border-t border-white/[0.08]">
        <div className="grid grid-cols-8 h-[58px]">
          {TABS.map((tab) => (
            <button
              key={tab}
              data-tour={tab}
              onClick={() => setActiveTab(tab)}
              aria-current={activeTab === tab ? "page" : undefined}
              className={`relative min-w-0 flex flex-col items-center justify-center gap-1 ${
                activeTab === tab ? "text-neon" : "text-white/75"
              }`}
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8"
                   strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
                <path d={TAB_ICONS[tab]} />
              </svg>
              <span className="text-[10px] font-semibold leading-none">{tab}</span>
              {tab === "Trades" && incoming > 0 && (
                <span aria-label="Trade offer waiting" className="absolute top-2 right-[22%] w-2 h-2 rounded-full bg-bid-red" />
              )}
              {tab === "Auction" && room && (
                <span className="absolute top-1.5 right-1/4 w-1.5 h-1.5 rounded-full bg-neon animate-live-blink" />
              )}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

const CREATING_STEPS = ["Opening your room…", "Shuffling the player pool…", "Getting the ten teams ready…", "Nearly there…"];

// The server says when the room is ready, so the bar only creeps towards the end
// (slower the longer it takes) and never fills before then.
function CreatingRoom() {
  const [seconds, setSeconds] = useState(0);
  useEffect(() => {
    const tick = setInterval(() => setSeconds((n) => n + 0.4), 400);
    return () => clearInterval(tick);
  }, []);
  const step = Math.min(Math.floor(seconds / 1.6), CREATING_STEPS.length - 1);
  const progress = 92 * (1 - Math.exp(-seconds / 4));
  return (
    <div className="flex h-full flex-col items-center justify-center gap-5 px-6 text-center" role="status" data-testid="creating-room">
      <Gavel className="h-28 w-28 text-white" />
      <h1 className="page-title">Creating your room</h1>
      <p className="text-lg text-white/70">{CREATING_STEPS[step]}</p>
      <div className="h-2 w-64 overflow-hidden border-2 border-white" aria-hidden="true">
        <div className="h-full bg-neon transition-[width] duration-[400ms] ease-linear"
          style={{ width: `${progress}%` }} />
      </div>
    </div>
  );
}

export default function RoomPage() {
  const { status, error, creating } = useRoom();
  const { logout } = useAuth();
  const navigate = useNavigate();

  if (status === "in-room") return <InRoomLayout />;
  if (creating) return <CreatingRoom />;

  return (
    <div className="h-full overflow-y-auto">
      <div className="flex items-center justify-end gap-2 px-4 pt-4">
        <ThemeToggle />
        <button onClick={() => { logout(); navigate('/login'); }}
          className="btn-ink px-3 py-1.5 text-xs">
          Sign out
        </button>
      </div>

      <div className="max-w-2xl mx-auto px-4 py-10">
        <div className="text-center mb-10">
          <h1 className="page-title">Auction Rooms</h1>
          <p className="text-white/40 mt-2 text-sm">Create a private room or join one with a code</p>
        </div>

        {error && (
          <div className="flex items-center gap-2 bg-[#C4220F] border-2 border-[#fff] text-[#fff] font-bold text-sm px-4 py-3 mb-6">
            <span>⚠</span> {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
          <CreateRoomForm />
          <JoinRoomForm />
        </div>
      </div>
    </div>
  );
}
