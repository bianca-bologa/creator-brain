export type Plural = { one: string; few?: string; other: string };
export type Message = string | Plural;
export type Dictionary = Record<string, Message>;
