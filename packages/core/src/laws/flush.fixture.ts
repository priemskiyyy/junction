/** Lets every queued promise continuation run before the story goes on. */
export const flush = async () => {
  for (let turn = 0; turn < 40; turn += 1) {
    await Promise.resolve();
  }
};
