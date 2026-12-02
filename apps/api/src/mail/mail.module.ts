import { Global, Module } from "@nestjs/common";
import { ConfigModule } from "@nestjs/config";
import { PrismaService } from "../common/prisma.service";
import { MailService } from "./mail.service";

@Global()
@Module({
  imports: [ConfigModule],
  providers: [MailService, PrismaService],
  exports: [MailService]
})
export class MailModule {}
