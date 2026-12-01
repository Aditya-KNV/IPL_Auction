import { useState, useEffect, useCallback, useRef } from 'react';
import { useSocket } from '../context/SocketContext';

const SPEAKING_LEVEL = 0.025;
const SPEAKING_CHECK_MS = 150;
const AUDIO = { echoCancellation: true, noiseSuppression: true, autoGainControl: true };

const micError = (err) => {
  if (err?.name === 'NotAllowedError') return 'Microphone access was blocked. Allow it in your browser settings and try again.';
  if (err?.name === 'NotFoundError') return 'No microphone was found.';
  return 'Could not start your microphone.';
};

const without = (object, key) => {
  const copy = { ...object };
  delete copy[key];
  return copy;
};

// The room's voice channel. Each pair of participants has its own WebRTC
// connection; whoever joins calls the people already there.
export const useVoice = (roomCode) => {
  const { socket } = useSocket();
  const [status, setStatus] = useState('idle'); // idle | joining | joined
  const [participants, setParticipants] = useState([]);
  const [streams, setStreams] = useState({});
  const [links, setLinks] = useState({});       // socketId → connection state
  const [speaking, setSpeaking] = useState([]);
  const [muted, setMuted] = useState(false);
  const [deafened, setDeafened] = useState(false);
  const [error, setError] = useState('');

  const statusRef = useRef('idle');
  const attempt = useRef(0); // changes whenever a join is abandoned
  const peers = useRef(new Map());
  const localStream = useRef(null);
  const ice = useRef([]);
  const audio = useRef(null); // AudioContext used to show who is speaking
  const meters = useRef(new Map());

  const changeStatus = useCallback((value) => {
    statusRef.current = value;
    setStatus(value);
  }, []);

  const stopMeter = useCallback((id) => {
    meters.current.get(id)?.source.disconnect();
    meters.current.delete(id);
  }, []);

  const startMeter = useCallback((id, stream) => {
    if (!audio.current) return;
    stopMeter(id);
    const source = audio.current.createMediaStreamSource(stream);
    const analyser = audio.current.createAnalyser();
    analyser.fftSize = 512;
    source.connect(analyser);
    meters.current.set(id, { source, analyser, samples: new Uint8Array(analyser.fftSize) });
  }, [stopMeter]);

  const closePeer = useCallback((id) => {
    const peer = peers.current.get(id);
    if (!peer) return;
    peers.current.delete(id);
    peer.pc.onicecandidate = null;
    peer.pc.ontrack = null;
    peer.pc.onconnectionstatechange = null;
    peer.pc.close();
    stopMeter(id);
    setStreams((s) => without(s, id));
    setLinks((s) => without(s, id));
  }, [stopMeter]);

  // Stops the microphone and every connection.
  const teardown = useCallback(() => {
    attempt.current += 1;
    [...peers.current.keys()].forEach(closePeer);
    meters.current.forEach((meter) => meter.source.disconnect());
    meters.current.clear();
    localStream.current?.getTracks().forEach((track) => track.stop());
    localStream.current = null;
    audio.current?.close().catch(() => {});
    audio.current = null;
    setSpeaking([]);
    setDeafened(false);
    changeStatus('idle');
  }, [closePeer, changeStatus]);

  const offer = useCallback(async (id, pc, options) => {
    await pc.setLocalDescription(await pc.createOffer(options));
    socket.emit('voice:signal', { to: id, data: { description: pc.localDescription } });
  }, [socket]);

  const createPeer = useCallback((id, caller) => {
    closePeer(id);
    const pc = new RTCPeerConnection({ iceServers: ice.current });
    // `queue` keeps this peer's messages in the order they arrived.
    const peer = { pc, queue: Promise.resolve(), candidates: [], retried: false };
    peers.current.set(id, peer);
    localStream.current?.getTracks().forEach((track) => pc.addTrack(track, localStream.current));
    pc.onicecandidate = ({ candidate }) => {
      if (candidate) socket.emit('voice:signal', { to: id, data: { candidate } });
    };
    pc.ontrack = ({ streams: [stream] }) => {
      setStreams((s) => ({ ...s, [id]: stream }));
      startMeter(id, stream);
    };
    pc.onconnectionstatechange = () => {
      setLinks((s) => ({ ...s, [id]: pc.connectionState }));
      if (pc.connectionState === 'failed' && caller && !peer.retried) {
        peer.retried = true;
        offer(id, pc, { iceRestart: true }).catch((err) => console.error('[voice] retry', err));
      }
    };
    return peer;
  }, [socket, closePeer, offer, startMeter]);

  const join = useCallback(async () => {
    if (!socket?.connected || statusRef.current !== 'idle') return;
    setError('');
    if (!navigator.mediaDevices?.getUserMedia || !window.RTCPeerConnection) {
      setError('Voice needs a modern browser on a secure (https) address.');
      return;
    }
    changeStatus('joining');
    attempt.current += 1;
    const mine = attempt.current;

    // Created while handling the click, so the browser allows it to run.
    const Context = window.AudioContext || window.webkitAudioContext;
    audio.current = Context ? new Context() : null;
    audio.current?.resume().catch(() => {});

    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO });
    } catch (err) {
      if (mine === attempt.current) {
        teardown();
        setError(micError(err));
      }
      return;
    }
    if (mine !== attempt.current) {
      stream.getTracks().forEach((track) => track.stop());
      return;
    }
    localStream.current = stream;
    stream.getAudioTracks().forEach((track) => { track.enabled = !muted; });
    startMeter(socket.id, stream);

    socket.emit('voice:join', { muted }, (res) => {
      if (mine !== attempt.current) return;
      if (res.error) {
        teardown();
        setError(res.error);
        return;
      }
      ice.current = res.iceServers;
      changeStatus('joined');
      res.peers.forEach(({ socketId }) => {
        const peer = createPeer(socketId, true);
        offer(socketId, peer.pc).catch((err) => console.error('[voice] offer', err));
      });
    });
  }, [socket, muted, teardown, createPeer, offer, startMeter, changeStatus]);

  const leave = useCallback(() => {
    socket?.emit('voice:leave');
    teardown();
    setError('');
  }, [socket, teardown]);

  useEffect(() => {
    if (!socket || !roomCode) return undefined;
    const askWho = () => socket.emit('voice:who', {}, (res) => setParticipants(res.participants));

    const onState = ({ participants: list }) => {
      setParticipants(list);
      const present = new Set(list.map((p) => p.socketId));
      [...peers.current.keys()].filter((id) => !present.has(id)).forEach(closePeer);
    };

    const onSignal = ({ from, data }) => {
      if (statusRef.current !== 'joined') return;
      const peer = data.description?.type === 'offer' && !peers.current.has(from)
        ? createPeer(from, false)
        : peers.current.get(from);
      if (!peer) return;
      const { pc } = peer;
      peer.queue = peer.queue.then(async () => {
        if (data.description) {
          await pc.setRemoteDescription(data.description);
          if (data.description.type === 'offer') {
            await pc.setLocalDescription(await pc.createAnswer());
            socket.emit('voice:signal', { to: from, data: { description: pc.localDescription } });
          }
          const waiting = peer.candidates.splice(0);
          for (const candidate of waiting) await pc.addIceCandidate(candidate);
        } else if (data.candidate) {
          if (pc.remoteDescription) await pc.addIceCandidate(data.candidate);
          else peer.candidates.push(data.candidate);
        }
      }).catch((err) => console.error('[voice] signal', err));
    };

    const onRemoved = ({ reason }) => {
      teardown();
      setError(reason);
    };
    const onDisconnect = () => {
      const wasIn = statusRef.current !== 'idle';
      teardown();
      setParticipants([]);
      if (wasIn) setError('The connection dropped. Join voice again.');
    };

    askWho();
    socket.on('room:joined', askWho);
    socket.on('voice:state', onState);
    socket.on('voice:signal', onSignal);
    socket.on('voice:removed', onRemoved);
    socket.on('disconnect', onDisconnect);
    return () => {
      socket.off('room:joined', askWho);
      socket.off('voice:state', onState);
      socket.off('voice:signal', onSignal);
      socket.off('voice:removed', onRemoved);
      socket.off('disconnect', onDisconnect);
      // Leaving the room screen also leaves the call.
      if (statusRef.current !== 'idle') socket.emit('voice:leave');
      teardown();
      setParticipants([]);
    };
  }, [socket, roomCode, closePeer, createPeer, teardown]);

  const self = participants.find((p) => p.socketId === socket?.id);
  const hostMuted = status === 'joined' && !!self?.hostMuted;
  const micOff = muted || deafened || hostMuted;

  useEffect(() => {
    localStream.current?.getAudioTracks().forEach((track) => { track.enabled = !micOff; });
  }, [micOff, status]);

  useEffect(() => {
    if (status === 'joined') socket?.emit('voice:update', { muted: muted || deafened, deafened });
  }, [socket, status, muted, deafened]);

  useEffect(() => {
    if (status !== 'joined') return undefined;
    const timer = setInterval(() => {
      const loud = [];
      meters.current.forEach(({ analyser, samples }, id) => {
        analyser.getByteTimeDomainData(samples);
        let sum = 0;
        for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
        if (Math.sqrt(sum / samples.length) > SPEAKING_LEVEL) loud.push(id);
      });
      setSpeaking((old) => (old.join() === loud.join() ? old : loud));
    }, SPEAKING_CHECK_MS);
    return () => clearInterval(timer);
  }, [status]);

  // Like Discord: unmuting while deafened also restores sound.
  const toggleMute = useCallback(() => {
    if (deafened) {
      setDeafened(false);
      setMuted(false);
    } else setMuted((m) => !m);
  }, [deafened]);
  const toggleDeafen = useCallback(() => setDeafened((d) => !d), []);
  const hostMute = useCallback((socketId, value) => {
    socket?.emit('voice:host-mute', { socketId, muted: value });
  }, [socket]);

  return {
    status, participants, streams, links, speaking, muted: micOff, deafened, hostMuted, error,
    selfId: socket?.id, join, leave, toggleMute, toggleDeafen, hostMute,
  };
};
