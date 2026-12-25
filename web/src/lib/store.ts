/** Small things worth remembering on this phone. Private browsing may refuse, and then nothing is remembered. */
export const remember = (key: string, value: string): void => {
  try {
    localStorage.setItem(`7atelna.${key}`, value);
  } catch {
    // Blocked storage. The page works without it.
  }
};

export const recall = (key: string): string | null => {
  try {
    return localStorage.getItem(`7atelna.${key}`);
  } catch {
    return null;
  }
};
