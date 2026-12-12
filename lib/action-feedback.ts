import { t } from '@/lib/i18n';
/** Success copy is based on confirmed server results, never on optimistic UI state. */
export function actionFeedback(url:string,method:string,body:unknown,result:unknown):string|null{
 const path=url.split('?')[0].replace(/^\/api\/w\/[^/]+\//,'/api/'),input=(body??{}) as Record<string,unknown>,data=(result??{}) as Record<string,unknown>;
 if(path.startsWith('/api/auth/')||/\/billing$|\/support\/(checkout|capture)$/.test(path))return null;
 if(/^\/api\/prompts\/[^/]+\/favorite$/.test(path))return data.isFavorite?t("action.feedback.added.to.favorites"):t("action.feedback.removed.from.favorites");
 if(/^\/api\/prompts\/[^/]+\/copy$/.test(path))return null;
 if(/^\/api\/prompts\/[^/]+\/reviews$/.test(path))return t("action.feedback.review.saved");
 if(/^\/api\/prompts\/[^/]+\/comments$/.test(path))return input.parentId?t("action.feedback.reply.added"):t("action.feedback.comment.added");
 if(/^\/api\/comments\/[^/]+\/react$/.test(path))return null; // The reaction itself is immediate visual feedback.
 if(/^\/api\/comments\/[^/]+$/.test(path))return method==='DELETE'?t("action.feedback.comment.deleted"):t("action.feedback.comment.updated");
 if(path==='/api/prompts'){
   if(data.firstPrompt)return null; // The first-prompt celebration provides feedback.
   return input.status==='published'?t("action.feedback.prompt.published"):t("action.feedback.draft.saved");
 }
 if(/^\/api\/prompts\/[^/]+$/.test(path)){
   if(method==='DELETE')return t("action.feedback.prompt.moved.to.trash");
   if(data.versionCreated)return t("action.feedback.new.version.saved");
   if(data.justPublished)return t("action.feedback.prompt.published");
   if(input.status==='archived')return t("action.feedback.prompt.archived");
   return t("action.feedback.prompt.updated");
 }
 if(path==='/api/collections')return t("action.feedback.collection.created");
 if(/^\/api\/collections\/[^/]+$/.test(path))return method==='DELETE'?t("action.feedback.collection.moved.to.trash"):method==='PATCH'?t("action.feedback.collection.updated"):data.inCollection===false?t("action.feedback.prompt.removed.from.collection"):t("action.feedback.prompt.added.to.collection");
 if(path==='/api/trash')return t("action.feedback.item.restored");
 if(path==='/api/profile')return t("action.feedback.profile.saved");
 if(path==='/api/accounts')return input.action==='suspend'?t("AccountsView.account.suspended"):input.action==='activate'?t("AccountsView.account.reactivated"):input.action==='reset-password'?t("AccountsView.password.reset"):input.action==='revoke-sessions'?t("action.feedback.sessions.revoked"):method==='POST'?t("action.feedback.user.created"):t("action.feedback.account.updated");
 if(/\/simulate$/.test(path))return t("action.feedback.simulation.complete");
 if(input.action==='verify-price')return t("action.feedback.stripe.price.verified");
 return t("action.feedback.changes.saved");
}
