export const STAND_IN_TRANSCRIPT =
  "Stand-in transcript: no vision model read this page, so this line stands in for what is printed on it.";

export const transcribePage = () => ({ text: STAND_IN_TRANSCRIPT, illegible: false });

export const verifyPage = () => ({ differences: [] });
