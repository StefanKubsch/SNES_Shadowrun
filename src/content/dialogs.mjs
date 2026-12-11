// Validated dialog programs, topic names and portrait references are shared with
// the worker. Text identifiers stay at the printer compatibility boundary.
export const GREETING = 'greeting',
  TALK = 'talk',
  FALLBACK = 'fallback';

export const dialogContent = (mem) => mem.gameContent.dialogContent;
