// Plays the ABC sheet music on riff and song pages with abcjs's harmonica sound
// (General MIDI program 22, set in each .abc file), highlighting notes as they play,
// in the sheet music and on the harmonica chart.
(() => {
  for (const player of document.querySelectorAll(".tune-player")) {
    const play = player.querySelector(".tune-play");
    const loop = player.querySelector(".tune-loop");
    const speed = player.querySelector(".tune-speed");
    // The page already shows the title and harp, so leave them off the sheet music.
    const abc = player.dataset.abc.replace(/^[TC]:.*\n/gm, "");
    const [tune] = ABCJS.renderAbc(player.querySelector(".tune-sheet"), abc, {
      responsive: "resize",
      add_classes: true,
    });
    // The hole written above each note, such as "^-4'", keyed by the note's drawn elements.
    const holes = new Map();
    for (const line of tune.lines) {
      for (const staff of line.staff || []) {
        for (const voice of staff.voices) {
          for (const note of voice) {
            const tab = note.chord?.find((c) => c.position === "above")?.name;
            if (!tab || !note.abselem) continue;
            for (const el of note.abselem.elemset) holes.set(el, tab);
          }
        }
      }
    }
    let synth = null;
    let timer = null;
    let lit = [];

    const light = (elements) => {
      for (const el of lit) el.classList.remove("is-playing");
      // Read the layout so a hole that plays twice in a row starts its pulse again.
      void player.offsetWidth;
      lit = (elements || []).flat();
      // A note can sound several holes, such as -(3'4'), which is -3' and -4'.
      const tabs = new Set(lit.flatMap((el) => {
        const tab = holes.get(el) || "";
        const sign = tab.startsWith("-") ? "-" : "";
        return (tab.match(/(?:10|[1-9])(?:'{1,3}|o)?/g) || []).map((hole) => sign + hole);
      }));
      for (const tab of tabs) lit.push(...player.querySelectorAll(`.tune-harp [data-tab="${tab}"]`));
      for (const el of lit) el.classList.add("is-playing");
    };

    const stop = () => {
      synth?.stop();
      timer?.stop();
      synth = timer = null;
      light();
      play.textContent = "▶ Play";
    };

    const start = async () => {
      play.textContent = "■ Stop";
      const rate = Number(speed.value);
      const qpm = tune.getBpm() * rate;
      const audioContext = ABCJS.synth.activeAudioContext() || new AudioContext();
      await audioContext.resume();
      synth = new ABCJS.synth.CreateSynth();
      await synth.init({
        audioContext,
        visualObj: tune,
        millisecondsPerMeasure: tune.millisecondsPerMeasure() / rate,
      });
      await synth.prime();
      timer = new ABCJS.TimingCallbacks(tune, {
        qpm,
        eventCallback: (ev) => {
          if (ev) return light(ev.elements);
          if (loop.checked && synth) {
            synth.stop();
            timer.stop();
            start().catch(stop);
          } else {
            stop();
          }
        },
      });
      synth.start();
      timer.start();
    };

    play.addEventListener("click", () => (synth ? stop() : start().catch(stop)));
    speed.addEventListener("change", () => { if (synth) { stop(); start().catch(stop); } });
    play.disabled = false;
  }
})();
