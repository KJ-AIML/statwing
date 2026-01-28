/// <reference types="vite/client" />

type AiObservation = {
  position: number[];
  velocity: number[];
  rotation: number[];
  mode: "arcade" | "realistic";
};

type AiAction = {
  thrust: number;
  pitch: number;
  roll: number;
  yaw: number;
};

declare global {
  interface Window {
    aiBridge?: {
      getAction: (obs: AiObservation) => Promise<AiAction>;
    };
  }
}

export {};
