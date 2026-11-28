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

  @All('api/auth/*')
  async handleAuth(@Req() req: Request, @Res() res: Response): Promise<void> {
    // Behind nginx in production, X-Real-IP is already populated with the
    // validated single-hop client IP. In local development or direct TCP calls
    // without nginx, Express's req.ip / socket peer address fills the gap so
    // Better Auth's audit hook never loses client attribution.
    if (!req.headers['x-real-ip']) {
      const peerIp = req.ip ?? req.socket?.remoteAddress;
      if (peerIp) {
        req.headers['x-real-ip'] = peerIp;
      }
    }

    await this.handler(req, res);
  }
}
