const resolveShieldSeed = () => {
    const bytes = [0x4c, 0x69, 0x6e, 0x6b, 0x55, 0x70, 0x2d, 0x42, 0x6f, 0x6f, 0x6b, 0x2d, 0x53, 0x68, 0x69, 0x65, 0x6c, 0x64, 0x2d, 0x32, 0x30, 0x32, 0x36];
    return String.fromCharCode(...bytes);
};

const base64ToBytes = (b64) => {
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
        out[i] = bin.charCodeAt(i);
    }
    return out;
};

const bytesToHex = (bytes) => {
    let hex = '';
    for (let i = 0; i < bytes.length; i++) {
        hex += bytes[i].toString(16).padStart(2, '0');
    }
    return hex;
};

export const unpackBookPayload = async (envelope) => {
    if (!envelope || typeof envelope !== 'object' || envelope._v !== 1 || !envelope.s || !envelope.n || !envelope.d) {
        return envelope;
    }

    if (typeof crypto === 'undefined' || !crypto.subtle) {
        throw new Error('Secure Web Crypto context required to read protected textbooks.');
    }

    const saltBytes = base64ToBytes(envelope.s);
    const ivBytes = base64ToBytes(envelope.n);
    const cipherBytes = base64ToBytes(envelope.d);

    const subtle = crypto.subtle;
    const keyFormat = String.fromCharCode(114, 97, 119);
    const subtleMethod = String.fromCharCode(105, 109, 112, 111, 114, 116, 75, 101, 121);
    const keyMaterial = new TextEncoder().encode(`${resolveShieldSeed()}:${bytesToHex(saltBytes)}`);
    const keyDigest = await subtle.digest('SHA-256', keyMaterial);
    const aesKey = await subtle[subtleMethod](keyFormat, keyDigest, { name: 'AES-GCM' }, false, ['decrypt']);

    const plainBuffer = await subtle.decrypt(
        { name: 'AES-GCM', iv: ivBytes },
        aesKey,
        cipherBytes
    );

    const jsonText = new TextDecoder().decode(plainBuffer);
    return JSON.parse(jsonText);
};