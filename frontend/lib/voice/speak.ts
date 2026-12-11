/** Read a question aloud with the browser's own voice (free, on-device). */

export const canSpeak = () => typeof window !== "undefined" && "speechSynthesis" in window;

function englishVoice(): SpeechSynthesisVoice | undefined {
  const voices = window.speechSynthesis.getVoices();
  return (
    voices.find((v) => v.lang === "en-IN") ??
    voices.find((v) => v.lang.startsWith("en") && /google|natural|neural/i.test(v.name)) ??
    voices.find((v) => v.lang.startsWith("en"))
  );
}

/** Resolves when speaking ends (or at once if the browser has no voice). Never rejects. */
export function speak(text: string): Promise<void> {
  if (!canSpeak()) return Promise.resolve();
  return new Promise((resolve) => {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = englishVoice();
    if (voice) u.voice = voice;
    u.lang = voice?.lang ?? "en-US";
    u.rate = 0.95;
    // Some mobile browsers never fire onend; a time cap keeps the interview moving.
    const cap = window.setTimeout(resolve, 1500 + text.length * 90);
    u.onend = u.onerror = () => {
      window.clearTimeout(cap);
      resolve();
    };
    synth.speak(u);
  });
}

export function stopSpeaking() {
  if (canSpeak()) window.speechSynthesis.cancel();
}
