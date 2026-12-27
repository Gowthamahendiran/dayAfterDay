export const flowCategories = ["Back","Biceps","Calves","Cardio","Chest","Core","Forearms","Glutes","Legs","Neck","Shoulders","Triceps"] as const;
export const flowGroups: Record<string, () => FlowExercise[]> = {
  "Back": () => require("./back.json"),
  "Biceps": () => require("./biceps.json"),
  "Calves": () => require("./calves.json"),
  "Cardio": () => require("./cardio.json"),
  "Chest": () => require("./chest.json"),
  "Core": () => require("./core.json"),
  "Forearms": () => require("./forearms.json"),
  "Glutes": () => require("./glutes.json"),
  "Legs": () => require("./legs.json"),
  "Neck": () => require("./neck.json"),
  "Shoulders": () => require("./shoulders.json"),
  "Triceps": () => require("./triceps.json"),
};
export type FlowExercise = { id: string; name: string; equipment: string; type: 'Weighted' | 'Bodyweight'; frames: string[]; duration: number };
