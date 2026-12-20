import type { UserRole } from "../../generated/prisma/enums.js";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}

export type PublicUser = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
};

export function toPublicUser(
  user: Pick<AuthenticatedUser, "id" | "email" | "name" | "role">,
): PublicUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
  };
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
    }
  }
}
