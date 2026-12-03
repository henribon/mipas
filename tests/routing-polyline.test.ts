import { describe, expect, it } from 'vitest';
import { decodePolyline } from '@/routing';

// Google's polyline encoding, written here so the decoder can be checked on
// negative latitudes and longitudes (the fixed example in routing.test.ts has none).
function encodeValue(valor: number) {
  let n = valor < 0 ? ~(valor << 1) : valor << 1;
  let saida = '';
  while (n >= 0x20) {
    saida += String.fromCharCode((0x20 | (n & 0x1f)) + 63);
    n >>= 5;
  }
  return saida + String.fromCharCode(n + 63);
}

function encodePolyline(pontos: [number, number][], precision: number) {
  const fator = 10 ** precision;
  let lat = 0;
  let lng = 0;
  let saida = '';
  for (const [la, ln] of pontos) {
    const dLat = Math.round(la * fator) - lat;
    const dLng = Math.round(ln * fator) - lng;
    lat += dLat;
    lng += dLng;
    saida += encodeValue(dLat) + encodeValue(dLng);
  }
  return saida;
}

describe('decodePolyline with negative coordinates', () => {
  const pontos: [number, number][] = [
    [-10.5, 20.25],
    [-10.6, -20.1],
    [5, -5],
    [-33.86, 151.2],
  ];

  it('round-trips points in the southern and western hemispheres at precision 5', () => {
    const decodificado = decodePolyline(encodePolyline(pontos, 5), 5);
    expect(decodificado).toHaveLength(pontos.length);
    decodificado.forEach(([lat, lng], i) => {
      expect(lat).toBeCloseTo(pontos[i][0], 5);
      expect(lng).toBeCloseTo(pontos[i][1], 5);
    });
  });

  it('defaults to precision 6', () => {
    const decodificado = decodePolyline(encodePolyline(pontos, 6));
    expect(decodificado[1][1]).toBeCloseTo(-20.1, 6);
    expect(decodificado[3][0]).toBeCloseTo(-33.86, 6);
  });
});
