"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoImageStorage = void 0;
exports.closeMongoImageStorage = closeMongoImageStorage;
exports.validImageIds = validImageIds;
exports.storeMongoSchoolImage = storeMongoSchoolImage;
exports.ownedMongoSchoolImageId = ownedMongoSchoolImageId;
exports.readMongoSchoolImage = readMongoSchoolImage;
exports.deleteMongoSchoolImage = deleteMongoSchoolImage;
const mongodb_1 = require("mongodb");
const node_crypto_1 = require("node:crypto");
const errors_1 = require("./errors");
let client;
async function closeMongoImageStorage() { const previous = client; client = undefined; await previous?.close(); }
function unavailable() { return new errors_1.AppError(503, 'IMAGE_STORAGE_UNAVAILABLE', 'MongoDB image storage is unavailable. Check the backend image storage settings.'); }
function publicOrigin() {
    try {
        const url = new URL(process.env.IMAGE_PUBLIC_BASE_URL || '');
        if (url.username || url.password || url.pathname !== '/' || url.search || url.hash || !(url.protocol === 'https:' || (url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))))
            throw Error();
        return url.origin;
    }
    catch {
        throw unavailable();
    }
}
exports.mongoImageStorage = {
    async collection() {
        const uri = process.env.IMAGE_MONGODB_URI;
        if (!uri || !/^mongodb(?:\+srv)?:\/\//.test(uri))
            throw unavailable();
        client ??= new mongodb_1.MongoClient(uri, { maxPoolSize: 5, serverSelectionTimeoutMS: 5000, connectTimeoutMS: 5000, socketTimeoutMS: 15000 });
        return client.db(process.env.IMAGE_MONGODB_DATABASE || 'portahive_images').collection('school_images');
    }
};
const idPattern = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
function validImageIds(organizationId, id) { return idPattern.test(organizationId) && idPattern.test(id); }
async function storeMongoSchoolImage(organizationId, purpose, bytes) {
    const origin = publicOrigin(), id = (0, node_crypto_1.randomUUID)();
    if (!validImageIds(organizationId, id) || !bytes.length || bytes.length > 1048576)
        throw new errors_1.AppError(400, 'INVALID_IMAGE', 'Invalid school image.');
    try {
        await (await exports.mongoImageStorage.collection()).insertOne({ _id: id, organizationId, purpose, bytes: new mongodb_1.Binary(bytes), createdAt: new Date() });
    }
    catch {
        throw unavailable();
    }
    return `${origin}/api/v1/public/school-images/${organizationId}/${id}.webp`;
}
function ownedMongoSchoolImageId(organizationId, url) {
    try {
        const parsed = new URL(url), match = /^\/api\/v1\/public\/school-images\/([^/]+)\/([^/]+)\.webp$/.exec(parsed.pathname);
        return parsed.origin === publicOrigin() && !parsed.search && !parsed.hash && match && match[1] === organizationId && validImageIds(organizationId, match[2]) ? match[2] : null;
    }
    catch {
        return null;
    }
}
async function readMongoSchoolImage(organizationId, id) {
    if (!validImageIds(organizationId, id))
        return null;
    try {
        const image = await (await exports.mongoImageStorage.collection()).findOne({ _id: id, organizationId });
        return image ? Buffer.from(image.bytes.value()) : null;
    }
    catch {
        throw unavailable();
    }
}
async function deleteMongoSchoolImage(organizationId, id) {
    try {
        await (await exports.mongoImageStorage.collection()).deleteOne({ _id: id, organizationId });
    }
    catch {
        throw unavailable();
    }
}
