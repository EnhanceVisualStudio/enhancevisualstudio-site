"""Build a portable, clearly labeled preview from the actual rental page source."""
import base64
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT.parent / "outputs" / "EVS-Studio-Booking-Preview.html"
html = (ROOT / "studio-rental.html").read_text()
html = re.sub(r'<link[^>]+(?:fonts\.googleapis|fonts\.gstatic)[^>]*>', '', html)
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">', lambda m: '<style>' + (ROOT / m[1]).read_text() + '</style>', html)
html = re.sub(r'<script type="module" src="[^"]+"></script>', '', html)
logo = base64.b64encode((ROOT / "assets/enhance-visual-studio-logo.webp").read_bytes()).decode()
html = html.replace('src="assets/enhance-visual-studio-logo.webp"', 'src="data:image/webp;base64,' + logo + '"')
html = re.sub(r'<link rel="icon"[^>]+>', '', html)
html = html.replace('<main id="main"', '<div role="note" style="padding:.8rem;text-align:center;background:#342913;color:#ffe6a6;font:600 .85rem system-ui">PREVIEW ONLY · Sample availability · No real reservations, payments, or emails</div><main id="main"')
html = re.sub(r'href="(?!https:|mailto:|#|data:)([^"]+\.html(?:[^\"]*)?)"', lambda m: 'href="https://www.enhancevisualstudio.com/' + m[1] + '"', html)
schedule = (ROOT / "assets/studio-schedule.mjs").read_text().replace('export ', '')
catalog = (ROOT / "assets/booking-catalog.mjs").read_text().replace('export ', '')
shared = re.sub(r'^import .*?;\s*', '', (ROOT / "script.js").read_text())
booking = re.sub(r'^import .*?;\s*', '', (ROOT / "assets/studio-booking.mjs").read_text())
mock = '''
const previewSlots = new Set(slotKeys(addDays(pacificDate(), 1), 600, 120));
window.fetch = async (input, options = {}) => {
  const url = new URL(input, "https://preview.example.invalid");
  if (url.pathname === "/api/studio/availability") {
    const day = url.searchParams.get("date"), duration = Number(url.searchParams.get("duration"));
    return Response.json({ok:true,date:day,duration,amount:rentalAmount(duration),starts:availableStarts(day,duration,[...previewSlots])});
  }
  if (url.pathname === "/api/studio/reservations") {
    const data = JSON.parse(options.body);
    const labels = {majority:"MAJORITY"};
    for (const slot of slotKeys(data.date,data.start,data.duration)) previewSlots.add(slot);
    return Response.json({ok:true,reference:"EVS-R-"+crypto.randomUUID().toUpperCase(),status:"pending",date:data.date,start:data.start,duration:data.duration,amount:rentalAmount(data.duration),payment:{recipient:'Raheim Romario D.',method:data.paymentMethod,label:labels[data.paymentMethod],instructions:"Preview only. Your real studio payment instructions will appear here after setup. No payment should be sent for this demonstration."},message:"This is a demonstration reservation. No real time was held, no email was sent, and no payment was requested."},{status:201});
  }
  throw Error("Only demonstration studio reservations are enabled in this preview.");
};
'''
script = '<script type="module">\n' + schedule + '\n' + catalog + '\n' + mock + '\n(() => {\n' + shared + '\n})();\n(() => {\n' + booking + '\n})();\n</script>'
html = html.replace('</body>', script + '\n</body>')
OUT.parent.mkdir(exist_ok=True)
OUT.write_text(html)
print(str(OUT))
