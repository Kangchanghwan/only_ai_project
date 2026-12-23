/** multer는 파일 이름을 latin1로 읽는다. UTF-8 이름(한글 등)을 되살린다. 이미 제대로 읽힌 이름이나 되살릴 수 없는 이름은 그대로 둔다 */
export const decodeUploadName = (name: string): string => {
    if (/[^\x00-\xff]/.test(name)) return name;
    const decoded = Buffer.from(name, 'latin1').toString('utf8');
    return decoded.includes('\uFFFD') ? name : decoded;
};
