// SPDX-License-Identifier: GPL-3.0-or-later
//! A single DPAPI operation per source, not per channel. Per-row authenticated
//! encryption keeps large imports practical and binds each URL to its media ID.

use super::Result;
use htv_core::sources::Source;
use ring::{
    aead,
    rand::{SecureRandom, SystemRandom},
};
use zeroize::Zeroizing;

const ERROR: &str = "credentials";
const KEY_LEN: usize = 32;

pub(super) struct Vault {
    pub(super) source: Source,
    key: aead::LessSafeKey,
    random: SystemRandom,
}

impl Vault {
    pub(super) fn create(source: &Source) -> Result<Vec<u8>> {
        let json = Zeroizing::new(serde_json::to_vec(source).map_err(|_| ERROR)?);
        let mut data = Zeroizing::new(Vec::with_capacity(KEY_LEN + json.len()));
        data.resize(KEY_LEN, 0);
        SystemRandom::new().fill(&mut data).map_err(|_| ERROR)?;
        data.extend_from_slice(&json);
        dpapi(&mut data, true)
    }

    pub(super) fn open(mut protected: Vec<u8>) -> Result<Self> {
        let data = Zeroizing::new(dpapi(&mut protected, false)?);
        let (bytes, source) = data.split_at_checked(KEY_LEN).ok_or(ERROR)?;
        let key = aead::UnboundKey::new(&aead::AES_256_GCM, bytes).map_err(|_| ERROR)?;
        Ok(Self {
            source: serde_json::from_slice(source).map_err(|_| ERROR)?,
            key: aead::LessSafeKey::new(key),
            random: SystemRandom::new(),
        })
    }

    pub(super) fn seal(&self, kind: &str, id: &str, url: &str) -> Result<Vec<u8>> {
        let mut nonce = [0; aead::NONCE_LEN];
        self.random.fill(&mut nonce).map_err(|_| ERROR)?;
        let mut bytes = url.as_bytes().to_vec();
        self.key
            .seal_in_place_append_tag(
                aead::Nonce::assume_unique_for_key(nonce),
                aead::Aad::from(format!("{kind}:{id}")),
                &mut bytes,
            )
            .map_err(|_| ERROR)?;
        bytes.extend_from_slice(&nonce);
        Ok(bytes)
    }

    pub(super) fn reveal(&self, kind: &str, id: &str, mut data: Vec<u8>) -> Result<String> {
        let offset = data.len().checked_sub(aead::NONCE_LEN).ok_or(ERROR)?;
        let (bytes, nonce) = data.split_at_mut(offset);
        let plain = self
            .key
            .open_in_place(
                aead::Nonce::try_assume_unique_for_key(nonce).map_err(|_| ERROR)?,
                aead::Aad::from(format!("{kind}:{id}")),
                bytes,
            )
            .map_err(|_| ERROR)?;
        std::str::from_utf8(plain)
            .map(str::to_owned)
            .map_err(|_| ERROR)
    }
}

#[cfg(windows)]
#[allow(unsafe_code)]
fn dpapi(input: &mut [u8], protect: bool) -> Result<Vec<u8>> {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::{
        Foundation::LocalFree,
        Security::Cryptography::{
            CRYPT_INTEGER_BLOB, CRYPTPROTECT_UI_FORBIDDEN, CryptProtectData, CryptUnprotectData,
        },
    };
    use zeroize::Zeroize;

    let data = CRYPT_INTEGER_BLOB {
        cbData: input.len().try_into().map_err(|_| ERROR)?,
        pbData: input.as_mut_ptr(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // SAFETY: the input lives throughout the synchronous call. Successful
    // calls allocate the output with LocalAlloc, released exactly once below.
    unsafe {
        let ok = if protect {
            CryptProtectData(
                &data,
                null(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        } else {
            CryptUnprotectData(
                &data,
                null_mut(),
                null(),
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut output,
            )
        };
        if ok == 0 || output.pbData.is_null() {
            return Err(ERROR);
        }
        let bytes = std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
        let result = bytes.to_vec();
        bytes.zeroize();
        LocalFree(output.pbData.cast());
        Ok(result)
    }
}

#[cfg(not(windows))]
fn dpapi(_: &mut [u8], _: bool) -> Result<Vec<u8>> {
    Err(ERROR)
}
