import { t } from '@/lib/i18n';
/** Success copy is based on confirmed server results, never on optimistic UI state. */
export function actionFeedback(url:string,method:string,body:unknown,result:unknown):string|null{
 const path=url.split('?')[0].replace(/^\/api\/w\/[^/]+\//,'/api/'),input=(body??{}) as Record<string,unknown>,data=(result??{}) as Record<string,unknown>;
 if(path.startsWith('/api/auth/')||/\/billing$|\/support\/(checkout|capture)$/.test(path))return null;
 if(/^\/api\/prompts\/[^/]+\/favorite$/.test(path))return data.isFavorite?t('Ajouté aux favoris','Added to favorites'):t('Retiré des favoris','Removed from favorites');
 if(/^\/api\/prompts\/[^/]+\/copy$/.test(path))return null;
 if(/^\/api\/prompts\/[^/]+\/reviews$/.test(path))return t('Avis enregistré','Review saved');
 if(/^\/api\/prompts\/[^/]+\/comments$/.test(path))return input.parentId?t('Réponse ajoutée','Reply added'):t('Commentaire ajouté','Comment added');
 if(/^\/api\/comments\/[^/]+\/react$/.test(path))return null; // The reaction itself is immediate visual feedback.
 if(/^\/api\/comments\/[^/]+$/.test(path))return method==='DELETE'?t('Commentaire supprimé','Comment deleted'):t('Commentaire modifié','Comment updated');
 if(path==='/api/prompts'){
   if(data.firstPrompt)return null; // The first-prompt celebration provides feedback.
   return input.status==='published'?t('Prompt publié','Prompt published'):t('Brouillon enregistré','Draft saved');
 }
 if(/^\/api\/prompts\/[^/]+$/.test(path)){
   if(method==='DELETE')return t('Prompt mis à la corbeille','Prompt moved to trash');
   if(data.versionCreated)return t('Nouvelle version enregistrée','New version saved');
   if(data.justPublished)return t('Prompt publié','Prompt published');
   if(input.status==='archived')return t('Prompt archivé','Prompt archived');
   return t('Prompt modifié','Prompt updated');
 }
 if(path==='/api/collections')return t('Collection créée','Collection created');
 if(/^\/api\/collections\/[^/]+$/.test(path))return method==='DELETE'?t('Collection mise à la corbeille','Collection moved to trash'):method==='PATCH'?t('Collection modifiée','Collection updated'):data.inCollection===false?t('Prompt retiré de la collection','Prompt removed from collection'):t('Prompt ajouté à la collection','Prompt added to collection');
 if(path==='/api/trash')return t('Élément restauré','Item restored');
 if(path==='/api/profile')return t('Profil enregistré','Profile saved');
 if(path==='/api/accounts')return input.action==='suspend'?t('Compte suspendu','Account suspended'):input.action==='activate'?t('Compte réactivé','Account reactivated'):input.action==='reset-password'?t('Mot de passe réinitialisé','Password reset'):input.action==='revoke-sessions'?t('Sessions déconnectées','Sessions revoked'):method==='POST'?t('Utilisateur créé','User created'):t('Compte mis à jour','Account updated');
 if(/\/simulate$/.test(path))return t('Simulation terminée','Simulation complete');
 if(input.action==='verify-price')return t('Tarif Stripe vérifié','Stripe price verified');
 return t('Modification enregistrée','Changes saved');
}
