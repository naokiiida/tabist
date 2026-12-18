import type { backup as en } from "../en/backup";

export const backup: Record<keyof typeof en, string> = {
	backup_failureAuth:
		"Google Drive へのバックアップには再ログインが必要です。設定 → バックアップから再接続してください。",
	backup_failure: "Google Drive へのバックアップに失敗しました",
	backup_failureDetail: "Google Drive へのバックアップに失敗しました: $1",
	backup_failureNetwork:
		"Google Drive へのバックアップに失敗しました。Google に接続できません",
	backup_failureNetworkDetail:
		"Google Drive へのバックアップに失敗しました。Google に接続できません: $1",
	backup_lastBackupAt: "前回のバックアップ: $1",
	backup_noBackupYet: "バックアップはまだありません",
	backup_stateSkipped: "前回のバックアップから変更はありません ($1)。",
	backup_stateDone_one:
		"$2 にバックアップしました。Drive に $1 件保存されています。",
	backup_stateDone_other:
		"$2 にバックアップしました。Drive に $1 件保存されています。",
	backup_errorSignInResponse: "ログインの応答が不正です",
	backup_errorSignInCancelled: "ログインがキャンセルされました",
	backup_errorTokenRejected: "Google がアクセストークンを拒否しました",
};
