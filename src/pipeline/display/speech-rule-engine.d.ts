declare module "speech-rule-engine" {
  interface SpeechRuleEngine {
    setupEngine(options: Record<string, string>): Promise<void>;
    engineReady(): Promise<void>;
    toSpeech(mathml: string): string;
  }
  const engine: SpeechRuleEngine;
  export default engine;
}
