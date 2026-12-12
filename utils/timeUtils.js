export function getEpasedTime(startTime) {
  const elapsedMs = Math.max(0, performance.now() - startTime);

  if (elapsedMs < 1000) {
    return `${Math.round(elapsedMs)}ms`;
  }

  const totalSeconds = Math.floor(elapsedMs / 1000);
  const hours = String(Math.floor(totalSeconds / 3600)).padStart(2, "0");
  const minutes = String(Math.floor((totalSeconds % 3600) / 60)).padStart(
    2,
    "0",
  );
  const seconds = String(totalSeconds % 60).padStart(2, "0");

  return `${hours}h${minutes}m${seconds}s`;
}
