import { toast } from 'sonner';
import { BusinessError } from '../data/repository.ts';

// Renvoie false si l'action a échoué ; l'utilisateur en est alors déjà informé.
export async function runAction(
  failureMessage: string,
  action: () => Promise<unknown>,
): Promise<boolean> {
  try {
    await action();
    return true;
  } catch (error) {
    if (error instanceof BusinessError) {
      toast.error(error.message);
    } else {
      console.error(failureMessage, error);
      toast.error(failureMessage);
    }
    return false;
  }
}
