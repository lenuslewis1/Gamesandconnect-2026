import type { DbGalleryImage } from "@/lib/supabase";

const photos: [number, string][] = [
    [4448, "The host lifts the microphone as teammates cheer in Santa hats and antlers"],
    [4534, "A player in blue leans back just beneath the limbo bar"],
    [4544, "A Games & Connect facilitator cheers alongside the limbo crowd"],
    [4453, "Four colleagues line up beside the DJ booth"],
    [4487, "A player holds up number three as the team queues for limbo"],
    [4492, "A teammate in a Santa hat watches from beside the wooden stand"],
    [4525, "A player looks up at the bar with her numbered card in hand"],
    [4529, "A teammate in a teal shirt takes his turn under the bar"],
    [4537, "Colleagues laugh together between the tables"],
    [4581, "The host checks his phone as a player raises a hand beside the stand"],
    [4589, "A smiling player covers his face as colleagues film the moment"],
    [4689, "A competitor grips the rope with both hands during tug-of-war"],
    [4705, "Players take their places in the taped lanes for the fitness challenge"],
    [4740, "Guests dance with hands raised and Christmas antlers lit up"],
];

export const rootsKeyGallery: DbGalleryImage[] = photos.map(([id, caption]) => ({
    id: `roots-key-${id}`,
    image_url: `/assets/games-connect/roots-key/${id}.webp`,
    caption,
    category: "roots-key",
    created_at: "2026-12-09T16:00:00Z",
}));
