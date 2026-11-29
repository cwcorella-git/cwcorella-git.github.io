export function importRaw(input: string): Promise<CryptoKey>;
export const b64: (u8: Uint8Array) => string;
export const unb64: (s: string) => Uint8Array;
export interface EncryptedDocJson { iv: string; ct: string; salt: string }
export interface Sealer {
	mode: 'passphrase' | 'rawkey';
	seal(bytes: Uint8Array): Promise<Uint8Array>;
	open(blob: Uint8Array): Promise<Uint8Array>;
	sealDoc(text: string): Promise<EncryptedDocJson>;
	openDoc(enc: EncryptedDocJson): Promise<string>;
}
export function makeSealer(secret: string, mode?: 'passphrase' | 'rawkey'): Promise<Sealer>;
