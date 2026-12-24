import { guessContentType, safeStorageName, uploadToStorage } from "@/lib/storage/client";
import { storagePaths, type StorageDriverName } from "@/lib/storage/types";

/** Uploads a file for Settings straight to private storage. Record it with a server action afterwards. */
export function uploadOrgFile(driver: StorageDriverName, file: File) {
  return uploadToStorage({
    driver,
    pathname: `${storagePaths.orgDocumentPrefix}${safeStorageName(file.name)}`,
    file,
    contentType: guessContentType(file),
    payload: { kind: "org-document" },
  });
}
