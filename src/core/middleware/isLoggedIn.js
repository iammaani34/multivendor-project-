import { ApiError } from "../utils/api-error.js";
import { asyncHandler } from "../utils/async-handler.js";
import jwt from "jsonwebtoken";
// --- FIX ---
// We need the User and Admin models to find the full user/admin object
// Your version only attached the token payload (req.user = decodedAccessToken)
// This version finds the full object from the DB, which is more secure and reliable.
import User from "../../models/User.model.js";
import Admin from "../../models/Admin.model.js";

const isLoggedIn = (allowedRoles = []) =>
  asyncHandler(async (req, res, next) => {
    let accessToken = null;

    // --- FIX 1: Find token in BOTH cookies and Bearer header ---
    // Your code only checked req.cookies.accessToken.
    // This prevented Postman's "Authorization" tab (Bearer Token) from working.
    // This code checks cookies first, then checks the header.
    if (req.cookies?.accessToken) {
      accessToken = req.cookies.accessToken;
      console.log("Found token in cookies.");
    } else if (req.headers.authorization?.startsWith("Bearer")) {
      accessToken = req.headers.authorization.split(" ")[1];
      console.log("Found token in Bearer header.");
    }
    // --- END OF FIX 1 ---

    if (!accessToken) {
      throw new ApiError(401, "You are not logged in. No token provided.");
    }

    let decodedAccessToken;
    try {
      // Verify the token
      decodedAccessToken = jwt.verify(
        accessToken,
        process.env.ACCESS_TOKEN_SECRET
      );
      console.log("Decoded Access Token:", decodedAccessToken);
    } catch (jwtError) {
      // --- FIX 2: Better error handling ---
      // This logic clearly separates expired token errors from other invalid token errors.
      console.log("JWT Error:", jwtError.name, jwtError.message);
      if (jwtError.name === "TokenExpiredError") {
        throw new ApiError(401, "Access token has expired");
      }
      // All other token errors (invalid signature, malformed, etc.)
      throw new ApiError(401, "Token verification failed");
      // --- END OF FIX 2 ---
    }

    // --- FIX 3: Attach the FULL User/Admin object, not just the token ---
    // Your code did req.user = decodedAccessToken. This is not secure
    // and can lead to bugs if the user's data (like role) has changed
    // since the token was created.
    // This code uses the ID from the token to find the *current* user
    // from the database.
    if (!decodedAccessToken || !decodedAccessToken._id) {
      throw new ApiError(401, "Invalid access token payload");
    }

    let currentRole = null;
    let entityType = null;

    if (decodedAccessToken.userRole) {
      // It's a User
      const user = await User.findById(decodedAccessToken._id).select("-userPassword");
      if (!user) {
        throw new ApiError(401, "Invalid token. User not found.");
      }
      req.user = user; // Attach the full user object
      currentRole = user.userRole;
      entityType = "user";
      console.log("User authenticated:", req.user.userEmail);
    } else if (decodedAccessToken.adminRole) {
      // It's an Admin
      const admin = await Admin.findById(decodedAccessToken._id).select("-adminPassword");
      if (!admin) {
        throw new ApiError(401, "Invalid token. Admin not found.");
      }
      req.admin = admin; // Attach the full admin object
      currentRole = admin.adminRole;
      entityType = "admin";
      console.log("Admin authenticated:", req.admin.adminEmail);
    } else {
      throw new ApiError(401, "Invalid token: No role information found");
    }
    // --- END OF FIX 3 ---

    // If specific roles are required, check if current role is allowed
    // This logic is the same as yours, but it's now checking the role
    // from the database, not just the token.
    if (allowedRoles.length > 0 && !allowedRoles.includes(currentRole)) {
      throw new ApiError(
        403,
        `Access denied. Your role (${currentRole}) is not allowed.`
      );
    }

    // Add role info to request for easy access
    req.currentRole = currentRole;
    req.entityType = entityType;

    next();
  });

export { isLoggedIn };