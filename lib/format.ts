export function cny(value: number) {
  const sign = value < 0 ? "-" : "";
  return `${sign}¥${Math.abs(value).toLocaleString("zh-CN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function thb(value: number) {
  const sign = value < 0 ? "-" : "";
  return `${sign}฿${Math.abs(value).toLocaleString("zh-CN", { maximumFractionDigits: 0 })}`;
}

export function num(value: number) {
  return value.toLocaleString("zh-CN", { maximumFractionDigits: 0 });
}

export function pct(value: number) {
  return `${Math.round(value * 100)}%`;
}
