// Draws a one-page bill as a PNG. A picture survives WhatsApp forwarding and can be
// read by someone who has never seen the app.
function drawBill({ C, t, rtl, title, from, month, monthName, days, rows, due }) {
  const W = 1080, PAD = 60, cell = (W - PAD * 2) / 7;
  const first = (C.parseKey(month + '-01').getDay() + 6) % 7;           // Monday first
  const weeks = Math.ceil((first + C.daysInMonth(month)) / 7);
  const H = 300 + weeks * 112 + 50 + rows.length * 64 + 150;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const g = cv.getContext('2d');
  g.direction = rtl ? 'rtl' : 'ltr';
  const font = (px, w = 500) => { g.font = `${w} ${px}px "Anek Latin", "Noto Nastaliq Urdu", sans-serif`; };
  const near = rtl ? W - PAD : PAD, far = rtl ? PAD : W - PAD;
  const write = (s, x, y, align, color) => { g.fillStyle = color; g.textAlign = align; g.fillText(s, x, y); };

  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H);
  g.fillStyle = '#7a1f2b'; g.fillRect(0, 0, W, 230);
  font(60, 700); write('\u2068' + title + '\u2069', near, 105, 'start', '#fff');
  font(36); write(`${monthName}${from ? '  |  ' + from : ''}`, near, 175, 'start', '#f3dcdf');

  g.direction = 'ltr';                                                  // calendars read 1..31 left to right
  C.monthDates(month).forEach((k, i) => {
    const n = first + i, x = PAD + (n % 7) * cell, y = 270 + Math.floor(n / 7) * 112, q = days[i + 1];
    g.strokeStyle = '#c5d5ec'; g.lineWidth = 2; g.strokeRect(x, y, cell, 112);
    font(26); write(String(i + 1), x + 12, y + 32, 'left', '#5a6578');
    if (q !== undefined) { font(44, 700); write(q > 0 ? String(q) : '✕', x + cell / 2, y + 86, 'center', q > 0 ? '#1b3f9c' : '#b3261e'); }
  });

  g.direction = rtl ? 'rtl' : 'ltr';
  let y = 270 + weeks * 112 + 70;
  for (const [label, value] of rows) {
    font(34); write(label, near, y, 'start', '#3a4354'); write(value, far, y, 'end', '#1e2430');
    g.strokeStyle = '#c5d5ec'; g.beginPath(); g.moveTo(PAD, y + 22); g.lineTo(W - PAD, y + 22); g.stroke();
    y += 64;
  }
  font(52, 700); write(t('due'), near, y + 32, 'start', '#7a1f2b'); write(due, far, y + 32, 'end', '#7a1f2b');
  return new Promise((ok) => cv.toBlob(ok, 'image/png'));
}
