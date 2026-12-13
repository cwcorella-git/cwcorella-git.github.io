// The asset tab's commits run one at a time: each is built on what the one before it wrote.
let queue: Promise<unknown> = Promise.resolve();

export function inTurn<T>(write: () => Promise<T>): Promise<T> {
	const run = queue.then(write);
	queue = run.catch(() => {});
	return run;
}
