/**
 * Talks to the Haritaly REST API: signs in, sends requests, turns failures into readable errors.
 * It knows nothing about MCP. The whole API is described at https://github.com/suderdagi/haritaly#api
 */

export const CATEGORIES = ['Restaurant', 'Cafe', 'Bar', 'Park', 'Museum', 'Shop', 'Hotel', 'Attraction', 'Other'] as const;
export type Category = (typeof CATEGORIES)[number];

/** A saved place, with the fields this server uses. */
export interface Place {
  id: number;
  name: string;
  category: string | null;
  address: string | null;
  city: string | null;
  notes: string | null;
  favoriteFood: string | null;
  favoriteDrink: string | null;
  latitude: number;
  longitude: number;
  isPrivate: boolean;
  user: { id: number; username: string | null; firstName: string | null };
  revisits: { count: number; lastAt: string | null };
  /** Meters from the point searched around. Only nearby results have it. */
  distance?: number;
}

export interface NewPlace {
  name: string;
  latitude: number;
  longitude: number;
  isPrivate: boolean;
  category?: Category;
  address?: string;
  city?: string;
  notes?: string;
  favoriteFood?: string;
  favoriteDrink?: string;
}

export interface NearbySearch {
  latitude: number;
  longitude: number;
  radius: number;
  category?: Category;
}

/** Every answer from the API has one of these two shapes. */
type Answer<T> = { success: true; data: T } | { success: false; error: string };

interface Session {
  token: string;
  userId: number;
}

export class HaritalyError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'HaritalyError';
    this.status = status;
  }
}

class SignInError extends HaritalyError {
  constructor() {
    super('Haritaly did not accept the email or password. Fix them in the settings and restart the server.', 401);
    this.name = 'SignInError';
  }
}

const TIMEOUT_MS = 15_000;

export class HaritalyClient {
  readonly #apiUrl: string;
  readonly #email: string;
  readonly #password: string;
  #session: Promise<Session> | null = null;

  constructor(config: { apiUrl: string; email: string; password: string }) {
    this.#apiUrl = config.apiUrl.replace(/\/$/, '');
    this.#email = config.email;
    this.#password = config.password;
  }

  /** The signed-in user's ID, to tell their places from the ones of people they follow. */
  async userId(): Promise<number> {
    return (await this.#getSession()).userId;
  }

  myPlaces(category?: Category): Promise<Place[]> {
    return this.#request('GET', `/places${query({ category })}`);
  }

  searchPlaces(text: string): Promise<Place[]> {
    return this.#request('GET', `/places/search${query({ q: text })}`);
  }

  nearbyPlaces({ latitude, longitude, radius, category }: NearbySearch): Promise<Place[]> {
    return this.#request('GET', `/places/nearby${query({ lat: latitude, lng: longitude, radius, category })}`);
  }

  savePlace(place: NewPlace): Promise<Place> {
    return this.#request('POST', '/places', place);
  }

  recordVisit(placeId: number): Promise<Place> {
    return this.#request('POST', `/places/${placeId}/visits`);
  }

  async #request<T>(method: string, path: string, body?: unknown): Promise<T> {
    const { token } = await this.#getSession();
    try {
      return await this.#send<T>(method, path, { token, body });
    } catch (error) {
      if (!(error instanceof HaritalyError && error.status === 401)) throw error;
      // The token ran out (it lasts 7 days): sign in again and repeat the request once
      this.#session = null;
      const { token: newToken } = await this.#getSession();
      return this.#send<T>(method, path, { token: newToken, body });
    }
  }

  /** Signs in on the first request and shares that session with every later one. */
  #getSession(): Promise<Session> {
    this.#session ??= this.#signIn().catch((error) => {
      // A wrong password is remembered: trying it again for every question would lock the account,
      // because Haritaly stops sign-in after 10 wrong passwords. Anything else is worth another try.
      if (!(error instanceof SignInError)) this.#session = null;
      throw error;
    });
    return this.#session;
  }

  async #signIn(): Promise<Session> {
    try {
      const { token, user } = await this.#send<{ token: string; user: { id: number } }>('POST', '/auth/login', {
        body: { email: this.#email, password: this.#password },
      });
      return { token, userId: user.id };
    } catch (error) {
      if (error instanceof HaritalyError && error.status === 401) throw new SignInError();
      throw error;
    }
  }

  async #send<T>(method: string, path: string, { token, body }: { token?: string; body?: unknown }): Promise<T> {
    let status: number;
    let answer: Answer<T>;
    try {
      const response = await fetch(this.#apiUrl + path, {
        method,
        headers: { 'content-type': 'application/json', ...(token && { authorization: `Bearer ${token}` }) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      status = response.status;
      answer = await response.json();
    } catch {
      // No connection, no answer in time, or an error page instead of JSON
      throw new HaritalyError('Could not reach Haritaly. Check the internet connection and try again.', 0);
    }

    if (!answer.success) throw new HaritalyError(answer.error, status);
    return answer.data;
  }
}

/** Builds "?q=kahve&radius=500", leaving out what isn't set. */
function query(params: Record<string, string | number | undefined>): string {
  const set = Object.entries(params).filter(([, value]) => value !== undefined);
  return set.length > 0 ? `?${new URLSearchParams(set.map(([key, value]) => [key, String(value)]))}` : '';
}
