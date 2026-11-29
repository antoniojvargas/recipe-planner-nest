export interface ParsedCookie {
  name: string;
  value: string;
  options: {
    path?: string;
    maxAge?: number;
    expires?: Date;
    httpOnly?: boolean;
    secure?: boolean;
    sameSite?: 'lax' | 'strict' | 'none';
  };
}

/** Convierte un `Set-Cookie` en nombre, valor y atributos para la API de cookies de Next. */
export function parseSetCookie(header: string): ParsedCookie | null {
  const [pair = '', ...attributes] = header.split(';');
  const separator = pair.indexOf('=');

  if (separator <= 0) {
    return null;
  }

  const name = pair.slice(0, separator).trim();
  const value = pair.slice(separator + 1).trim();
  const options: ParsedCookie['options'] = {};

  for (const attribute of attributes) {
    const [rawKey = '', ...rawValue] = attribute.split('=');
    const key = rawKey.trim().toLowerCase();
    const attributeValue = rawValue.join('=').trim();

    switch (key) {
      case 'path':
        options.path = attributeValue;
        break;
      case 'max-age':
        options.maxAge = Number(attributeValue);
        break;
      case 'expires':
        options.expires = new Date(attributeValue);
        break;
      case 'httponly':
        options.httpOnly = true;
        break;
      case 'secure':
        options.secure = true;
        break;
      case 'samesite': {
        const sameSite = attributeValue.toLowerCase();

        if (sameSite === 'lax' || sameSite === 'strict' || sameSite === 'none') {
          options.sameSite = sameSite;
        }
        break;
      }
    }
  }

  return { name, value, options };
}
