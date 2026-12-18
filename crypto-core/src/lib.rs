//! # crypto-core
//!
//! Toute la cryptographie de l'application est ici, et nulle part ailleurs.
//! Le JavaScript n'implémente aucune primitive : il fournit des octets
//! (mot de passe, texte clair) et ne reçoit que des octets chiffrés.
//!
//! ## Format d'un bloc chiffré
//!
//! ```text
//! sel (16 octets) || nonce (12 octets) || texte chiffré || tag GCM (16 octets)
//! ```
//!
//! - Clé : Argon2id (paramètres par défaut du crate `argon2`) appliqué au mot
//!   de passe et au sel, sortie de 32 octets → clé AES-256.
//! - Chiffrement : AES-256-GCM avec le nonce de 12 octets.
//! - Un nouveau sel **et** un nouveau nonce sont tirés à chaque chiffrement :
//!   la clé change donc à chaque fois, ce qui exclut toute réutilisation
//!   de couple (clé, nonce).
//!
//! ## Erreurs
//!
//! Le déchiffrement n'a qu'un seul cas d'échec observable
//! ([`CryptoError::Decryption`]) : on ne révèle jamais si c'est le mot de passe
//! ou les données qui sont en cause.

#![forbid(unsafe_code)]

use aes_gcm::aead::{Aead, KeyInit};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::Argon2;
use wasm_bindgen::prelude::*;
use zeroize::Zeroizing;

/// Taille du sel Argon2, en octets.
pub const SALT_LEN: usize = 16;
/// Taille du nonce AES-GCM, en octets.
pub const NONCE_LEN: usize = 12;
/// Taille du tag d'authentification GCM, en octets.
pub const TAG_LEN: usize = 16;
/// Taille de la clé AES-256, en octets.
pub const KEY_LEN: usize = 32;
/// En-tête placé devant le texte chiffré : sel puis nonce.
pub const HEADER_LEN: usize = SALT_LEN + NONCE_LEN;
/// Plus petite donnée chiffrée valide (texte clair vide).
pub const MIN_LEN: usize = HEADER_LEN + TAG_LEN;

/// Message unique renvoyé au JavaScript pour tout échec de déchiffrement.
pub const DECRYPTION_ERROR_MESSAGE: &str = "Déchiffrement impossible";

/// Erreurs possibles.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum CryptoError {
    /// Échec de déchiffrement, quelle qu'en soit la cause : mauvais mot de
    /// passe, données altérées, tronquées ou trop courtes.
    Decryption,
    /// Le chiffrement avec un mot de passe vide est refusé.
    EmptyPassword,
    /// Le générateur aléatoire du système n'a pas répondu.
    Random,
    /// La dérivation de clé ou le chiffrement a échoué (cas théorique).
    Encryption,
}

impl core::fmt::Display for CryptoError {
    fn fmt(&self, f: &mut core::fmt::Formatter<'_>) -> core::fmt::Result {
        let message = match self {
            CryptoError::Decryption => DECRYPTION_ERROR_MESSAGE,
            CryptoError::EmptyPassword => "Le mot de passe ne peut pas être vide",
            CryptoError::Random => "Générateur aléatoire indisponible",
            CryptoError::Encryption => "Chiffrement impossible",
        };
        f.write_str(message)
    }
}

impl std::error::Error for CryptoError {}

/// Dérive une clé AES-256 depuis le mot de passe et le sel avec Argon2id
/// (paramètres par défaut du crate). La clé est effacée de la mémoire
/// dès que la valeur retournée est détruite.
fn derive_key(password: &[u8], salt: &[u8]) -> Option<Zeroizing<[u8; KEY_LEN]>> {
    let mut key = Zeroizing::new([0u8; KEY_LEN]);
    Argon2::default()
        .hash_password_into(password, salt, key.as_mut())
        .ok()?;
    Some(key)
}

/// Chiffre `plaintext` avec une clé dérivée de `password`.
///
/// Retourne `sel || nonce || texte chiffré || tag`.
pub fn encrypt_bytes(password: &[u8], plaintext: &[u8]) -> Result<Vec<u8>, CryptoError> {
    if password.is_empty() {
        return Err(CryptoError::EmptyPassword);
    }

    let mut salt = [0u8; SALT_LEN];
    let mut nonce = [0u8; NONCE_LEN];
    getrandom::getrandom(&mut salt).map_err(|_| CryptoError::Random)?;
    getrandom::getrandom(&mut nonce).map_err(|_| CryptoError::Random)?;

    let key = derive_key(password, &salt).ok_or(CryptoError::Encryption)?;
    let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|_| CryptoError::Encryption)?;
    let ciphertext = cipher
        .encrypt(&Nonce::from(nonce), plaintext)
        .map_err(|_| CryptoError::Encryption)?;

    let mut out = Vec::with_capacity(HEADER_LEN + ciphertext.len());
    out.extend_from_slice(&salt);
    out.extend_from_slice(&nonce);
    out.extend_from_slice(&ciphertext);
    Ok(out)
}

/// Déchiffre une donnée produite par [`encrypt_bytes`].
///
/// Toute anomalie (données trop courtes, altérées, mauvais mot de passe)
/// donne la même erreur [`CryptoError::Decryption`], sans jamais paniquer.
pub fn decrypt_bytes(password: &[u8], data: &[u8]) -> Result<Vec<u8>, CryptoError> {
    if data.len() < MIN_LEN {
        return Err(CryptoError::Decryption);
    }

    let (salt, rest) = data.split_at(SALT_LEN);
    let (nonce, ciphertext) = rest.split_at(NONCE_LEN);
    let nonce: [u8; NONCE_LEN] = nonce.try_into().map_err(|_| CryptoError::Decryption)?;

    let key = derive_key(password, salt).ok_or(CryptoError::Decryption)?;
    let cipher = Aes256Gcm::new_from_slice(key.as_ref()).map_err(|_| CryptoError::Decryption)?;
    cipher
        .decrypt(&Nonce::from(nonce), ciphertext)
        .map_err(|_| CryptoError::Decryption)
}

// ---------------------------------------------------------------------------
// Accès au relais de synchronisation
// ---------------------------------------------------------------------------

/// Sel fixe propre à l'usage « relais » : la dérivation est déterministe (les
/// deux iPhone partagés obtiennent les mêmes accès) et indépendante des clés de
/// chiffrement, qui utilisent un sel aléatoire à chaque fois.
pub const RELAY_SALT: &[u8; SALT_LEN] = b"interim-relay-v1";

/// Taille de la sortie : identifiant d'espace (16 octets) || jeton d'accès (32 octets).
pub const RELAY_KEYS_LEN: usize = 48;

/// Dérive, du mot de passe de partage, l'identifiant de l'espace sur le relais
/// et le jeton qui en autorise l'accès (Argon2id, paramètres par défaut).
/// Le relais ne voit jamais le mot de passe, et ces valeurs ne permettent pas
/// de déchiffrer les données.
pub fn relay_keys_bytes(password: &[u8]) -> Result<Vec<u8>, CryptoError> {
    if password.is_empty() {
        return Err(CryptoError::EmptyPassword);
    }
    let mut out = vec![0u8; RELAY_KEYS_LEN];
    Argon2::default()
        .hash_password_into(password, RELAY_SALT, &mut out)
        .map_err(|_| CryptoError::Encryption)?;
    Ok(out)
}

// ---------------------------------------------------------------------------
// API WebAssembly
// ---------------------------------------------------------------------------
//
// Le mot de passe et le texte clair sont reçus *par valeur* (`Vec<u8>`) :
// wasm-bindgen les copie dans la mémoire du module, ce qui nous permet de les
// effacer (`Zeroizing`) dès la fin de l'opération au lieu de laisser une copie
// dans la mémoire linéaire du WebAssembly.

/// Chiffre `plaintext` avec `password` (octets UTF-8).
/// Retourne `sel (16) || nonce (12) || texte chiffré et tag`.
#[wasm_bindgen]
pub fn encrypt(password: Vec<u8>, plaintext: Vec<u8>) -> Result<Vec<u8>, JsError> {
    let password = Zeroizing::new(password);
    let plaintext = Zeroizing::new(plaintext);
    encrypt_bytes(&password, &plaintext).map_err(|e| JsError::new(&e.to_string()))
}

/// Déchiffre `data` avec `password` (octets UTF-8).
/// En cas d'échec, l'erreur est toujours « Déchiffrement impossible ».
#[wasm_bindgen]
pub fn decrypt(password: Vec<u8>, data: &[u8]) -> Result<Vec<u8>, JsError> {
    let password = Zeroizing::new(password);
    decrypt_bytes(&password, data).map_err(|_| JsError::new(DECRYPTION_ERROR_MESSAGE))
}

/// Identifiant d'espace (16 octets) || jeton d'accès (32 octets) pour le relais.
#[wasm_bindgen]
pub fn relay_keys(password: Vec<u8>) -> Result<Vec<u8>, JsError> {
    let password = Zeroizing::new(password);
    relay_keys_bytes(&password).map_err(|e| JsError::new(&e.to_string()))
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

#[cfg(test)]
mod tests {
    use super::*;

    const PASSWORD: &[u8] = "correct horse battery staple ✓".as_bytes();
    const TEXT: &[u8] = "{\"missions\":[{\"lieu\":\"Entrepôt Nord\"}]}".as_bytes();

    #[test]
    fn aller_retour_redonne_le_texte_origine() {
        let chiffre = encrypt_bytes(PASSWORD, TEXT).expect("chiffrement");
        let clair = decrypt_bytes(PASSWORD, &chiffre).expect("déchiffrement");
        assert_eq!(clair, TEXT);
    }

    #[test]
    fn aller_retour_texte_vide() {
        let chiffre = encrypt_bytes(PASSWORD, b"").expect("chiffrement");
        assert_eq!(chiffre.len(), MIN_LEN);
        assert_eq!(decrypt_bytes(PASSWORD, &chiffre).unwrap(), b"");
    }

    #[test]
    fn format_sel_nonce_puis_texte_chiffre_et_tag() {
        let chiffre = encrypt_bytes(PASSWORD, TEXT).unwrap();
        assert_eq!(chiffre.len(), SALT_LEN + NONCE_LEN + TEXT.len() + TAG_LEN);
        // Le texte clair n'apparaît pas tel quel dans la sortie.
        assert!(!chiffre.windows(TEXT.len()).any(|w| w == TEXT));
    }

    #[test]
    fn mauvais_mot_de_passe_echoue() {
        let chiffre = encrypt_bytes(PASSWORD, TEXT).unwrap();
        assert_eq!(
            decrypt_bytes(b"mauvais mot de passe", &chiffre),
            Err(CryptoError::Decryption)
        );
        // Un seul caractère de différence suffit.
        let mut presque = PASSWORD.to_vec();
        presque[0] ^= 0x01;
        assert_eq!(decrypt_bytes(&presque, &chiffre), Err(CryptoError::Decryption));
        assert_eq!(decrypt_bytes(b"", &chiffre), Err(CryptoError::Decryption));
    }

    #[test]
    fn donnees_alterees_un_octet_modifie_echoue() {
        let chiffre = encrypt_bytes(PASSWORD, TEXT).unwrap();
        // On altère tour à tour chaque octet : sel, nonce, texte chiffré et tag.
        for i in 0..chiffre.len() {
            let mut altere = chiffre.clone();
            altere[i] ^= 0x80;
            assert_eq!(
                decrypt_bytes(PASSWORD, &altere),
                Err(CryptoError::Decryption),
                "l'altération de l'octet {i} doit être détectée"
            );
        }
    }

    #[test]
    fn donnees_tronquees_ou_allongees_echouent() {
        let chiffre = encrypt_bytes(PASSWORD, TEXT).unwrap();
        assert_eq!(
            decrypt_bytes(PASSWORD, &chiffre[..chiffre.len() - 1]),
            Err(CryptoError::Decryption)
        );
        let mut allonge = chiffre.clone();
        allonge.push(0);
        assert_eq!(decrypt_bytes(PASSWORD, &allonge), Err(CryptoError::Decryption));
    }

    #[test]
    fn deux_chiffrements_du_meme_texte_different() {
        let a = encrypt_bytes(PASSWORD, TEXT).unwrap();
        let b = encrypt_bytes(PASSWORD, TEXT).unwrap();
        assert_ne!(a, b);
        assert_ne!(a[..SALT_LEN], b[..SALT_LEN], "le sel doit changer");
        assert_ne!(a[SALT_LEN..HEADER_LEN], b[SALT_LEN..HEADER_LEN], "le nonce doit changer");
        // Les deux restent déchiffrables.
        assert_eq!(decrypt_bytes(PASSWORD, &a).unwrap(), TEXT);
        assert_eq!(decrypt_bytes(PASSWORD, &b).unwrap(), TEXT);
    }

    #[test]
    fn donnees_trop_courtes_erreur_propre_sans_panique() {
        // Toutes les longueurs de 0 à MIN_LEN + 1 : aucune panique, une erreur.
        for len in 0..=MIN_LEN + 1 {
            let data = vec![0xAB; len];
            let resultat = std::panic::catch_unwind(|| decrypt_bytes(PASSWORD, &data));
            assert_eq!(
                resultat.expect("ne doit pas paniquer"),
                Err(CryptoError::Decryption),
                "longueur {len}"
            );
        }
    }

    #[test]
    fn erreurs_indiscernables_entre_mot_de_passe_et_donnees() {
        let chiffre = encrypt_bytes(PASSWORD, TEXT).unwrap();
        let mut altere = chiffre.clone();
        let dernier = altere.len() - 1;
        altere[dernier] ^= 1;

        let e_mdp = decrypt_bytes(b"autre", &chiffre).unwrap_err();
        let e_donnees = decrypt_bytes(PASSWORD, &altere).unwrap_err();
        let e_court = decrypt_bytes(PASSWORD, &[1, 2, 3]).unwrap_err();
        assert_eq!(e_mdp, e_donnees);
        assert_eq!(e_mdp, e_court);
        assert_eq!(e_mdp.to_string(), e_donnees.to_string());
        assert_eq!(e_mdp.to_string(), DECRYPTION_ERROR_MESSAGE);
    }

    #[test]
    fn mot_de_passe_vide_refuse_au_chiffrement() {
        assert_eq!(encrypt_bytes(b"", TEXT), Err(CryptoError::EmptyPassword));
    }

    #[test]
    fn relais_derivation_deterministe_et_distincte() {
        let a = relay_keys_bytes(PASSWORD).unwrap();
        let b = relay_keys_bytes(PASSWORD).unwrap();
        assert_eq!(a.len(), RELAY_KEYS_LEN);
        assert_eq!(a, b, "les deux iPhone doivent obtenir les mêmes accès");
        assert_ne!(a, relay_keys_bytes(b"autre mot de passe").unwrap());
        assert_ne!(a[..16], a[16..32], "identifiant et jeton indépendants");
        assert_eq!(relay_keys_bytes(b""), Err(CryptoError::EmptyPassword));
        // Le jeton ne déchiffre pas les données : ce n'est pas une clé utilisable telle quelle.
        let chiffre = encrypt_bytes(PASSWORD, TEXT).unwrap();
        assert_eq!(decrypt_bytes(&a, &chiffre), Err(CryptoError::Decryption));
    }

    #[test]
    fn grand_volume() {
        let gros: Vec<u8> = (0..200_000u32).map(|i| (i % 251) as u8).collect();
        let chiffre = encrypt_bytes(PASSWORD, &gros).unwrap();
        assert_eq!(decrypt_bytes(PASSWORD, &chiffre).unwrap(), gros);
    }
}
