import { All, Controller, Req, Res } from '@nestjs/common';
import { Request, Response } from 'express';
import { toNodeHandler } from 'better-auth/node';
import { Public } from '../common/authorization/public.decorator';
import { auth } from './auth.config';

// Better Auth is the authentication boundary itself: sign-in has to work
// without a session, and its admin routes check the session and role
// internally, so the global guards step aside for this catch-all.
@Public()
@Controller()
export class AuthController {
  private readonly handler = toNodeHandler(auth);

  @All('api/auth/{*path}')
  async handleAuth(@Req() req: Request, @Res() res: Response): Promise<void> {
    // Express resolves req.ip using `trust proxy = 1` (single-hop nginx
    // X-Forwarded-For in production, or direct socket peer locally). Overwrite
    // x-real-ip unconditionally so a direct caller cannot spoof audit attribution.
    const peerIp = req.ip ?? req.socket?.remoteAddress;
    if (peerIp) {
      req.headers['x-real-ip'] = peerIp;
    }

    await this.handler(req, res);
  }
}
