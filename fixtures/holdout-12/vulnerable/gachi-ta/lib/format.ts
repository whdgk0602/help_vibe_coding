export const formatDeparture = (iso: string) =>
  new Intl.DateTimeFormat("ko-KR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(iso));

export const formatPrice = (won: number) => (won === 0 ? "무료" : `${won.toLocaleString("ko-KR")}원`);
