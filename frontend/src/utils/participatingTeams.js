// Teams taking part in this room: someone has picked them, or they hold players.
export const participatingTeams = (teams, teamAssignments) => {
  const owned = new Set(Object.values(teamAssignments ?? {}).map((a) => String(a.teamId)));
  return (teams ?? []).filter((team) => owned.has(String(team._id)) || team.players?.length > 0);
};
