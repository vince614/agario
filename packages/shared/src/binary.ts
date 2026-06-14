/**
 * Helpers bas niveau d'encodage/decodage binaire sur DataView.
 *
 * BufferWriter pre-alloue un buffer reutilisable : on evite d'allouer un
 * ArrayBuffer par message (le GC du serveur nous remercie a 15 Hz x N joueurs).
 * Appeler reset() entre deux messages, puis buffer() retourne une copie exacte
 * de la portion ecrite (sliced) prete a etre envoyee sur la socket.
 */

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export class BufferWriter {
  private readonly arr: ArrayBuffer;
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  offset = 0;

  constructor(size = 1 << 16) {
    this.arr = new ArrayBuffer(size);
    this.bytes = new Uint8Array(this.arr);
    this.view = new DataView(this.arr);
  }

  reset(): this {
    this.offset = 0;
    return this;
  }

  u8(v: number): void {
    this.view.setUint8(this.offset, v);
    this.offset += 1;
  }

  i16(v: number): void {
    this.view.setInt16(this.offset, v, true);
    this.offset += 2;
  }

  u16(v: number): void {
    this.view.setUint16(this.offset, v, true);
    this.offset += 2;
  }

  u32(v: number): void {
    this.view.setUint32(this.offset, v, true);
    this.offset += 4;
  }

  f32(v: number): void {
    this.view.setFloat32(this.offset, v, true);
    this.offset += 4;
  }

  /** Chaine UTF-8 prefixee par sa longueur sur 1 octet (max 255). */
  string(s: string): void {
    const encoded = encoder.encode(s);
    this.u8(encoded.length);
    this.bytes.set(encoded, this.offset);
    this.offset += encoded.length;
  }

  /** Copie exacte de la portion ecrite, prete pour ws.send(). */
  buffer(): ArrayBuffer {
    return this.arr.slice(0, this.offset);
  }
}

export class BufferReader {
  private readonly view: DataView;
  private readonly bytes: Uint8Array;
  offset = 0;

  constructor(buf: ArrayBuffer) {
    this.view = new DataView(buf);
    this.bytes = new Uint8Array(buf);
  }

  u8(): number {
    const v = this.view.getUint8(this.offset);
    this.offset += 1;
    return v;
  }

  i16(): number {
    const v = this.view.getInt16(this.offset, true);
    this.offset += 2;
    return v;
  }

  u16(): number {
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  u32(): number {
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  f32(): number {
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  string(): string {
    const len = this.u8();
    const s = decoder.decode(this.bytes.subarray(this.offset, this.offset + len));
    this.offset += len;
    return s;
  }

  get remaining(): number {
    return this.view.byteLength - this.offset;
  }
}
