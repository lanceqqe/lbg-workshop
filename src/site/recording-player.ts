import clips from './sounds/clips.json';

// Vite fingerprints these files in dist. Only the URLs are bundled with the page.
const urls = import.meta.glob<string>('./sounds/*.{mp3,wav}', {
  eager: true, import: 'default', query: '?url&no-inline',
});
export type Clip = keyof typeof clips;
type Envelope = {
  attack?: number;
  hold?: number;
  decay?: number;
  group?: 'fault' | 'handling';
};
export type Voice = {
  adjust: (volume: number, rate?: number, pan?: number, cutoff?: number) => void;
  fade: (seconds?: number) => void;
};

export function createRecordingPlayer(onSilence: () => void) {
  const buffers = new Map<string, AudioBuffer>();
  const voices = new Map<Voice,Envelope['group']>();
  const abort = new AbortController();
  let context: AudioContext | undefined;
  let master: GainNode | undefined;
  let loading: Promise<void> | undefined;
  let enabled = false;
  let available = false;
  let level = .82;

  function audible() {
    return enabled && available && !document.hidden && context?.state === 'running';
  }

  function sync() {
    if (!context || !master) return;
    const active = enabled && available && !document.hidden;
    const now=context.currentTime, target=active?level:0;
    // A zero setting must end in digital silence. Cancel a pending
    // endpoint when the slider rises again during the fade.
    master.gain.cancelScheduledValues(now);
    master.gain.setTargetAtTime(target,now,target?.018:.010);
    if(!target)master.gain.setValueAtTime(0,now+.090);
    if (!active) {
      stop();
      // RequestAnimationFrame is suspended in a hidden tab. The scene must
      // drop its loop handles here, even if there won't be another frame.
      onSilence();
    } else if (context.state !== 'running') {
      void context.resume().catch(() => {});
    }
  }
  document.addEventListener('visibilitychange', sync, { signal: abort.signal });

  async function load(ctx: AudioContext) {
    const first: Clip[] = ['hall','engine','grip1','lift1','box1','clutch1','siren','jam','latch1','release1'];
    const queue = [...new Set([...first.map(k=>clips[k]),...Object.values(clips)].map(([file]) => String(file)))]
      .filter(file => !buffers.has(file));
    async function next() {
      while (queue.length && !abort.signal.aborted) {
        const file = queue.shift()!;
        try {
          const url = urls['./sounds/' + file];
          if (!url) throw Error('Unbundled recording');
          const response = await fetch(url, {signal:abort.signal});
          if (!response.ok) throw Error(String(response.status));
          const data = await ctx.decodeAudioData(await response.arrayBuffer());
          if (!abort.signal.aborted) buffers.set(file, data);
        } catch (error) {
          if (!abort.signal.aborted) console.warn('Workshop recording unavailable', file, error);
        }
      }
    }
    await Promise.all(Array.from({length:5}, next));
  }

  async function toggle() {
    if (enabled) {
      enabled = false;
      sync();
      return false;
    }
    try {
      if (!context) {
        context = new AudioContext({latencyHint:'interactive'});
        master = context.createGain();
        master.gain.value = 0;
        const limiter = context.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 5;
        limiter.ratio.value = 12;
        limiter.attack.value = .002;
        limiter.release.value = .16;
        // Catch transients faster than the compressor attack. Unity through
        // ±0.78, then a smooth knee with headroom at full volume.
        const ceiling=context.createWaveShaper();
        ceiling.curve=Float32Array.from({length:4097},(_,i)=>{
          const x=i/2048-1;
          return Math.abs(x)<=.78?x:Math.sign(x)*(.78+.18*Math.tanh((Math.abs(x)-.78)/.18));
        });
        master.connect(limiter).connect(ceiling).connect(context.destination);
      }
      // Resume in the click handler, before any asynchronous file operations.
      const resume = context.resume();
      loading ??= load(context).finally(() => { loading = undefined; });
      await resume;
      enabled = true;
      sync();
      return true;
    } catch (error) {
      console.warn('Workshop sound could not be enabled', error);
      return false;
    }
  }

  function stop(group?:Envelope['group'],keep?:ReadonlySet<Voice>) {
    for (const [voice,owner] of voices) if ((!group || owner===group)&&!keep?.has(voice)) voice.fade(.04);
  }
  function play(key: Clip, level: number, rate = 1, pan = 0, loop = false, cutoff = 18000, startAt = 0,
    envelope?:Envelope) {
    if (!audible() || !context || !master) return;
    const [file, start, length] = clips[key] as [string, number, number];
    const buffer = buffers.get(file);
    if(loop)startAt%=length;
    if (!buffer || startAt >= length) return;
    const ctx = context;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain(), direction = ctx.createStereoPanner();
    const now=ctx.currentTime;
    if (envelope?.attack) {
      gain.gain.setValueAtTime(0,now);
      gain.gain.linearRampToValueAtTime(level,now+envelope.attack);
    } else gain.gain.value = level;
    if (envelope?.decay) {
      gain.gain.setTargetAtTime(0,now+(envelope.hold??0),envelope.decay/4);
    }
    direction.pan.value = pan;
    const filter = loop || cutoff < 18000 ? ctx.createBiquadFilter() : undefined;
    if (filter) {
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      filter.Q.value = -.5;
      source.connect(filter).connect(gain);
    } else source.connect(gain);
    gain.connect(direction).connect(master);
    let stopAt = Infinity;
    const voice: Voice = {
      adjust(volume, speed = 1, balance = 0, hz = 18000) {
        if (stopAt!==Infinity) return;
        const now = ctx.currentTime;
        if (Math.abs(level-volume)>.0004) gain.gain.setTargetAtTime(level=volume, now, .042);
        if (Math.abs(rate-speed)>.002) source.playbackRate.setTargetAtTime(rate=speed, now, .05);
        if (Math.abs(pan-balance)>.003) direction.pan.setTargetAtTime(pan=balance, now, .065);
        if (filter && Math.abs(cutoff-hz)>8) filter.frequency.setTargetAtTime(cutoff=hz, now, .09);
      },
      fade(seconds = .075) {
        const now = ctx.currentTime;
        if(now+seconds>=stopAt)return;
        stopAt=now+seconds;
        if (gain.gain.cancelAndHoldAtTime) gain.gain.cancelAndHoldAtTime(now);
        else gain.gain.cancelScheduledValues(now);
        gain.gain.setTargetAtTime(0, now, seconds/5);
        source.stop(stopAt);
      },
    };
    voices.set(voice,envelope?.group);
    source.onended = () => {
      stopAt = -Infinity;
      voices.delete(voice);
      source.disconnect(); filter?.disconnect(); gain.disconnect(); direction.disconnect();
    };
    if (loop) {
      source.loop = true;
      source.loopStart = start;
      source.loopEnd = start + length;
      source.start(0, start + startAt);
    } else {
      // A take may share its file with the next one. Duration is in buffer time.
      source.start(0, start + startAt, length - startAt);
    }
    return voice;
  }

  return {
    play, stop, toggle, audible,
    time: () => context?.currentTime ?? 0,
    available(value: boolean) { available = value; sync(); },
    volume(value: number) { level = Math.max(0, Math.min(1, value)); sync(); },
    dispose() {
      enabled = false;
      abort.abort();
      stop();
      onSilence();
      buffers.clear();
      if (context) void context.close();
    },
  };
}
