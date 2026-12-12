import { AbilityBuilder, createMongoAbility, type MongoAbility } from "@casl/ability";
import { Injectable } from "@nestjs/common";

type AppAction = string;
type AppAbility = MongoAbility<[AppAction, string]>;

type RequestUser = {
  permissions?: string[];
};

@Injectable()
export class CaslAbilityFactory {
  createForUser(user: RequestUser): AppAbility {
    const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);

    for (const permission of user.permissions ?? []) {
      if (permission === "*") {
        can("manage", "all");
        continue;
      }

      const dot = permission.lastIndexOf(".");
      if (dot <= 0) continue;
      const subject = permission.slice(0, dot);
      const action = permission.slice(dot + 1);
      // CASL treats these two names as wildcards. Never derive either
      // from a non-star slug, even when it is explicitly named "manage".
      if (!subject || !action || subject === "all" || action === "manage") continue;
      can(action, subject);
    }

    return build();
  }

}
