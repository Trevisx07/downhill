/**
 * Long work happens in turns this long, and messages are read in between. So this is also the
 * longest wait for a cancel.
 */
export const TURN_MS = 25;

/** Returns a function that runs a callback once the messages that are waiting have been read. */
export function createRest(): (resume: () => void) => void {
  // Unlike a timer, a message to itself has no minimum wait, and it queues behind the others.
  const channel = new MessageChannel();
  let resumeWork: (() => void) | null = null;
  channel.port1.onmessage = () => {
    resumeWork?.();
  };
  return (resume) => {
    resumeWork = resume;
    channel.port2.postMessage(null);
  };
}
