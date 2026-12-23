/* ── the real sky over Lahore ───────────────────────────────────────────────
   The page's background stars are not scattered at random: they are where the
   actual stars are above Lahore at the moment the page is open, projected as
   if you were lying on your back looking straight up.

   Nothing here needs more than a few lines of spherical trigonometry, and the
   accuracy target is "a star lands on the right pixel", not an observatory —
   precession since J2000, nutation and refraction all move a star by far less
   than a pixel at this scale, so they are left out. */

export const LAHORE = { lat: 31.5204, lon: 74.3587 };

export type SkyPlace = { city: string; lat: number; lon: number };

/* The visitor's own sky. Their city is guessed from their clock's time zone,
   which the browser already knows: no location prompt, no lookup, nothing
   sent anywhere. A zone stands for its main city, which is close enough for
   a sky (a few hundred kilometres moves a star by about a degree). Unknown
   zones get Lahore's sky, as before. */
const ZONES: Record<string, [string, number, number]> = {
  "Asia/Karachi": ["Lahore", 31.52, 74.36],
  "Asia/Dubai": ["Dubai", 25.2, 55.27],
  "Asia/Riyadh": ["Riyadh", 24.71, 46.68],
  "Asia/Qatar": ["Doha", 25.29, 51.53],
  "Asia/Kolkata": ["Delhi", 28.61, 77.21],
  "Asia/Calcutta": ["Delhi", 28.61, 77.21],
  "Asia/Dhaka": ["Dhaka", 23.81, 90.41],
  "Asia/Singapore": ["Singapore", 1.35, 103.82],
  "Asia/Kuala_Lumpur": ["Kuala Lumpur", 3.14, 101.69],
  "Asia/Jakarta": ["Jakarta", -6.21, 106.85],
  "Asia/Bangkok": ["Bangkok", 13.76, 100.5],
  "Asia/Shanghai": ["Shanghai", 31.23, 121.47],
  "Asia/Hong_Kong": ["Hong Kong", 22.32, 114.17],
  "Asia/Tokyo": ["Tokyo", 35.68, 139.69],
  "Asia/Seoul": ["Seoul", 37.57, 126.98],
  "Asia/Istanbul": ["Istanbul", 41.01, 28.98],
  "Europe/Istanbul": ["Istanbul", 41.01, 28.98],
  "Asia/Tehran": ["Tehran", 35.69, 51.39],
  "Africa/Cairo": ["Cairo", 30.04, 31.24],
  "Africa/Lagos": ["Lagos", 6.52, 3.38],
  "Africa/Nairobi": ["Nairobi", -1.29, 36.82],
  "Africa/Johannesburg": ["Johannesburg", -26.2, 28.05],
  "Europe/London": ["London", 51.51, -0.13],
  "Europe/Dublin": ["Dublin", 53.35, -6.26],
  "Europe/Paris": ["Paris", 48.86, 2.35],
  "Europe/Berlin": ["Berlin", 52.52, 13.4],
  "Europe/Amsterdam": ["Amsterdam", 52.37, 4.9],
  "Europe/Madrid": ["Madrid", 40.42, -3.7],
  "Europe/Rome": ["Rome", 41.9, 12.5],
  "Europe/Stockholm": ["Stockholm", 59.33, 18.07],
  "Europe/Warsaw": ["Warsaw", 52.23, 21.01],
  "Europe/Zurich": ["Zurich", 47.38, 8.54],
  "Europe/Moscow": ["Moscow", 55.76, 37.62],
  "America/New_York": ["New York", 40.71, -74.01],
  "America/Toronto": ["Toronto", 43.65, -79.38],
  "America/Chicago": ["Chicago", 41.88, -87.63],
  "America/Denver": ["Denver", 39.74, -104.99],
  "America/Phoenix": ["Phoenix", 33.45, -112.07],
  "America/Los_Angeles": ["Los Angeles", 34.05, -118.24],
  "America/Vancouver": ["Vancouver", 49.28, -123.12],
  "America/Mexico_City": ["Mexico City", 19.43, -99.13],
  "America/Sao_Paulo": ["São Paulo", -23.55, -46.63],
  "America/Argentina/Buenos_Aires": ["Buenos Aires", -34.6, -58.38],
  "Australia/Sydney": ["Sydney", -33.87, 151.21],
  "Australia/Melbourne": ["Melbourne", -37.81, 144.96],
  "Pacific/Auckland": ["Auckland", -36.85, 174.76],
};

/** The visitor's sky: their time zone's city, or Lahore's. */
export function visitorPlace(): SkyPlace {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const z = ZONES[zone];
    if (z) return { city: z[0], lat: z[1], lon: z[2] };
  } catch {}
  return { city: "Lahore", ...LAHORE };
}

const RAD = Math.PI / 180;

/** Local sidereal time at a longitude, in degrees: which right ascension is
 *  crossing the meridian overhead right now. */
export function localSiderealDeg(date: Date, lonDeg = LAHORE.lon) {
  const daysSinceJ2000 = date.getTime() / 86_400_000 + 2_440_587.5 - 2_451_545.0;
  const gmst = 280.46061837 + 360.98564736629 * daysSinceJ2000;
  return (((gmst + lonDeg) % 360) + 360) % 360;
}

/** Altitude and azimuth (degrees; azimuth from north through east) of a star
 *  for an observer at `latDeg` when the local sidereal time is `lstDeg`. */
export function toHorizontal(raDeg: number, decDeg: number, lstDeg: number, latDeg = LAHORE.lat) {
  const h = (lstDeg - raDeg) * RAD;
  const dec = decDeg * RAD;
  const lat = latDeg * RAD;
  const sinAlt = Math.sin(dec) * Math.sin(lat) + Math.cos(dec) * Math.cos(lat) * Math.cos(h);
  const alt = Math.asin(Math.max(-1, Math.min(1, sinAlt)));
  const az = Math.atan2(
    -Math.sin(h) * Math.cos(dec),
    Math.sin(dec) * Math.cos(lat) - Math.cos(dec) * Math.sin(lat) * Math.cos(h),
  );
  return { alt: alt / RAD, az: ((az / RAD) + 360) % 360 };
}

/** Stereographic projection centred on the zenith, looking up: north at the
 *  top and — because you are underneath the sky, not above a map of it — east
 *  on the LEFT. The zenith lands at (0, 0) and the horizon on a circle of
 *  radius 2. Stereographic keeps constellation shapes true, which is the
 *  whole point: Orion has to look like Orion. */
export function projectZenith(altDeg: number, azDeg: number) {
  const r = 2 * Math.tan(((90 - altDeg) * RAD) / 2);
  const az = azDeg * RAD;
  return { x: -r * Math.sin(az), y: -r * Math.cos(az) };
}
