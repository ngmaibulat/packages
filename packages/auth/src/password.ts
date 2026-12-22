import bcrypt from "bcryptjs";

/** bcrypt ignores everything past this many bytes. */
export const MAX_PASSWORD_BYTES = 72;

/**
 * Hash a new password. Throws above 72 bytes: bcrypt would cut it silently, and
 * any password sharing the first 72 bytes would then be accepted.
 *
 * Only for new passwords. Verifying must not reject long ones, or users whose
 * hash was made before this check existed would be locked out.
 */
export async function hashPassword(pass: string): Promise<string> {
    const bytes = Buffer.byteLength(pass, "utf8");

    if (bytes > MAX_PASSWORD_BYTES) {
        throw new Error(`Password is too long: ${bytes} bytes, the limit is ${MAX_PASSWORD_BYTES} bytes`);
    }

    return bcrypt.hash(pass, 10);
}
