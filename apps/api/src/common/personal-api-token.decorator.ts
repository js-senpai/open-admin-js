import { SetMetadata } from "@nestjs/common";

/** Method-only opt-in. AuthGuard also requires admin realm and HTTP GET. */
export const PERSONAL_API_TOKEN_KEY = "openadminjs:personalApiToken";
export const AllowPersonalApiToken = () => SetMetadata(PERSONAL_API_TOKEN_KEY, true);
