// What a page is called when its address carries more than a name: "Reservations part=overview&record=5edd…&tab=live" is "Reservations, overview, live".
export const neat = title => {
  const [, page, q] = String(title).match(/^(.*?)\s*([^\s=&]+=\S.*|[^\s=&]+=)$/) ?? [];
  if (!q) return String(title);
  const more = q
    .split('&')
    .map(x => x.split('='))
    .filter(([, v = '']) => v && v.length < 25 && !/^[\d.,-]+$|^[a-f\d-]{12,}$/i.test(v))
    .map(([k, v]) => (/^(true|on|yes)$/i.test(v) ? k : v).replace(/[-_+]+/g, ' ').toLowerCase());
  return [page || 'Home', ...new Set(more)].join(', ');
};
