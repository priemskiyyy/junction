export const getClaimedAge = (age: number | undefined) => {
  if (age === undefined || !Number.isFinite(age)) {
    return null;
  }

  return Math.max(age, 0);
};
