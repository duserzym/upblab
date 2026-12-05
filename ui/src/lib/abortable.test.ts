import { expect, it, vi } from 'vitest';
import { abortable } from './abortable';
it('detaches a native consumer immediately even when the underlying invoke cannot cancel', async () => {
  const controller = new AbortController();
  let finish!: (n:number)=>void;
  const source = new Promise<number>(resolve=>finish=resolve);
  const consumer = abortable(source,controller.signal); controller.abort();
  await expect(consumer).rejects.toThrow(); finish(42); await expect(source).resolves.toBe(42);
});
it('handles a late native failure after cancellation without an unhandled rejection', async () => {
  const controller = new AbortController(); let fail!: (e:Error)=>void;
  const source = new Promise<number>((_resolve,reject)=>fail=reject);
  const consumer = abortable(source,controller.signal); controller.abort(); await expect(consumer).rejects.toThrow();
  fail(new Error('Late invented native error')); await Promise.resolve();
});
it('removes its signal listener on normal completion and accepts a pre-aborted signal', async () => {
  const controller = new AbortController(), remove = vi.spyOn(controller.signal,'removeEventListener');
  await expect(abortable(Promise.resolve(7),controller.signal)).resolves.toBe(7);expect(remove).toHaveBeenCalled();
  controller.abort();await expect(abortable(Promise.resolve(8),controller.signal)).rejects.toThrow();
});
