/** Anonymous device identity and seat credentials, kept on this phone only. */
export interface DeviceProfile {
  profileId: string;
  secret: string;
  name: string;
}

export interface SeatCredential {
  code: string;
  token: string;
  playerId: string;
  seatPin: string;
  name: string;
  tableName: string;
  joinedAt: number;
}

const PROFILE_KEY = 'pj.profile';
const SEATS_KEY = 'pj.seats';

function randomId(len: number): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

export function getProfile(): DeviceProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p.profileId && p.secret) return p;
    }
  } catch {
    /* ignore */
  }
  const p: DeviceProfile = { profileId: randomId(20), secret: randomId(40), name: '' };
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
  return p;
}

export function setProfileName(name: string): void {
  const p = getProfile();
  p.name = name;
  localStorage.setItem(PROFILE_KEY, JSON.stringify(p));
}

export function profileAuth() {
  const p = getProfile();
  return { profileId: p.profileId, secret: p.secret };
}

export function getSeats(): Record<string, SeatCredential> {
  try {
    return JSON.parse(localStorage.getItem(SEATS_KEY) ?? '{}');
  } catch {
    return {};
  }
}

export function getSeat(code: string): SeatCredential | null {
  return getSeats()[code] ?? null;
}

export function saveSeat(seat: SeatCredential): void {
  const all = getSeats();
  all[seat.code] = seat;
  localStorage.setItem(SEATS_KEY, JSON.stringify(all));
}

export function newActionId(): string {
  return randomId(16);
}
