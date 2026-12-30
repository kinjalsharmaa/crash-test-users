// A tester is only settings, so adding a new one never means changing the main code.
export type Tester = {
  id: string; name: string; age: number;
  screen: { width: number; height: number; touch: boolean; textScale: number };
  mouse: boolean;       // false = keyboard only, enforced in code (Stage 3)
  pauseMs: number;      // thinking time before each action
  about: string;        // who they are, for the AI
  habits: string[];     // how they behave, for the AI
};
