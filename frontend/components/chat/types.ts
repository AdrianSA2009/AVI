export type ChatRole = "sign" | "general";

/** Where a message came from; drives the bubble colour (teal = sign, brick = voice or text). */
export type MessageSource = "sign" | "voice";

export type MessageStatus = "received" | "sample" | "preview" | "translating" | "failed";

export type ChatMessage = {
  id: string;
  own: boolean;
  source: MessageSource;
  text: string;
  time: string;
  status: MessageStatus;
};
