/**
 * Centralized logic for profile completion checks and name formatting.
 */

/**
 * Ensures that a user's isProfileComplete flag is synchronized with their data.
 * Criteria: firstName, lastName, bio, and password (for Google-linked accounts).
 * Profile images are optional.
 * @param {Object} user - The user model instance
 */
export const ensureProfileCompleteness = async (user) => {
  if (!user) return false;

  const isComplete = Boolean(
    user.firstName?.trim() &&
    user.lastName?.trim() &&
    user.bio?.trim() &&
    (user.googleId ? user.password?.trim() : true),
  );

  if (user.isProfileComplete !== isComplete) {
    user.isProfileComplete = isComplete;
    if (typeof user.save === "function") {
      await user.save();
    }
  }

  return isComplete;
};

const normalizeNameWhitespace = (value) =>
  typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";

/**
 * Standardizes user name generation from firstName and lastName.
 * @param {string} firstName
 * @param {string} lastName
 * @returns {string} - The normalized full name
 */
export const formatFullName = (firstName, lastName) => {
  return [firstName, lastName].map(normalizeNameWhitespace).filter(Boolean).join(" ");
};

/**
 * Resolves firstName, lastName, and fullName from a decoded Google ID token.
 * Structured provider fields (given_name, family_name) win when present;
 * otherwise the whitespace-normalized display name (or email local-part)
 * is split into first word and remaining words without inventing a surname.
 * @param {Object} decodedToken
 * @returns {{ firstName: string, lastName: string, fullName: string }}
 */
export const resolveGoogleProfileNames = (decodedToken = {}) => {
  const givenName = normalizeNameWhitespace(decodedToken.given_name);
  const familyName = normalizeNameWhitespace(decodedToken.family_name);
  const displayName = normalizeNameWhitespace(decodedToken.name);
  const emailPrefix =
    typeof decodedToken.email === "string"
      ? normalizeNameWhitespace(decodedToken.email.split("@")[0])
      : "";

  let firstName = givenName;
  let lastName = familyName;

  if (!firstName && !lastName) {
    const fallbackName = displayName || emailPrefix;
    if (fallbackName) {
      const [firstWord = "", ...restWords] = fallbackName.split(" ");
      firstName = firstWord;
      lastName = restWords.join(" ");
    }
  } else if (firstName && !lastName && displayName.startsWith(`${firstName} `)) {
    lastName = displayName.slice(firstName.length).trim();
  } else if (!firstName && lastName && displayName.endsWith(` ${lastName}`)) {
    firstName = displayName.slice(0, displayName.length - lastName.length).trim();
  }

  return {
    firstName,
    lastName,
    fullName: formatFullName(firstName, lastName),
  };
};
