export interface PickedDriveFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes?: number;
  url?: string;
}

interface GooglePickerDoc {
  id: string;
  name: string;
  mimeType?: string;
  sizeBytes?: number;
  url?: string;
}

interface GooglePickerResponse {
  action: string;
  docs?: GooglePickerDoc[];
}

interface GooglePickerInstance {
  setVisible: (visible: boolean) => void;
}

interface GoogleDocsViewInstance {
  setMimeTypes: (mimeTypes: string) => GoogleDocsViewInstance;
  setIncludeFolders: (include: boolean) => GoogleDocsViewInstance;
}

interface GooglePickerBuilderInstance {
  addView: (view: unknown) => GooglePickerBuilderInstance;
  setOAuthToken: (token: string) => GooglePickerBuilderInstance;
  setCallback: (cb: (data: GooglePickerResponse) => void) => GooglePickerBuilderInstance;
  setOrigin: (origin: string) => GooglePickerBuilderInstance;
  setTitle: (title: string) => GooglePickerBuilderInstance;
  build: () => GooglePickerInstance;
}

interface GooglePickerNamespace {
  PickerBuilder: new () => GooglePickerBuilderInstance;
  DocsView: new (viewId?: string) => GoogleDocsViewInstance;
  ViewId: {
    DOCS: string;
    DOCS_IMAGES: string;
  };
  Action: {
    PICKED: string;
    CANCEL: string;
  };
}

declare global {
  interface Window {
    gapi?: {
      load: (
        api: string,
        options: {
          callback: () => void;
          onerror?: () => void;
        }
      ) => void;
    };
    google?: {
      picker?: GooglePickerNamespace;
    };
  }
}

let pickerLoadPromise: Promise<GooglePickerNamespace> | null = null;

export function loadGooglePickerApi(): Promise<GooglePickerNamespace> {
  if (window.google?.picker) {
    return Promise.resolve(window.google.picker);
  }
  if (pickerLoadPromise) return pickerLoadPromise;

  pickerLoadPromise = new Promise<GooglePickerNamespace>((resolve, reject) => {
    const loadPickerModule = () => {
      if (!window.gapi) {
        pickerLoadPromise = null;
        reject(new Error("Google API script loaded without gapi namespace."));
        return;
      }
      window.gapi.load("picker", {
        callback: () => {
          if (window.google?.picker) {
            resolve(window.google.picker);
          } else {
            pickerLoadPromise = null;
            reject(new Error("Google Picker failed to initialize."));
          }
        },
        onerror: () => {
          pickerLoadPromise = null;
          reject(new Error("Failed to load Google Picker widget."));
        },
      });
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      'script[src="https://apis.google.com/js/api.js"]'
    );
    if (existingScript) {
      if (window.gapi) {
        loadPickerModule();
      } else {
        existingScript.addEventListener("load", loadPickerModule, { once: true });
        existingScript.addEventListener(
          "error",
          () => {
            pickerLoadPromise = null;
            reject(new Error("Could not load Google API script."));
          },
          { once: true }
        );
      }
      return;
    }

    const script = document.createElement("script");
    script.src = "https://apis.google.com/js/api.js";
    script.async = true;
    script.defer = true;
    script.onload = loadPickerModule;
    script.onerror = () => {
      pickerLoadPromise = null;
      reject(new Error("Could not load Google API script."));
    };
    document.head.appendChild(script);
  });

  return pickerLoadPromise;
}

function getPickerOrigin(): string {
  return window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
    ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
    : window.location.origin;
}

export async function openGooglePicker(
  accessToken: string,
  mode: "audio" | "image"
): Promise<PickedDriveFile | null> {
  const pickerApi = await loadGooglePickerApi();

  return new Promise<PickedDriveFile | null>((resolve) => {
    const pickerOrigin = getPickerOrigin();
    const builder = new pickerApi.PickerBuilder()
      .setOAuthToken(accessToken)
      .setOrigin(pickerOrigin);

    if (mode === "image") {
      const imageView = new pickerApi.DocsView(pickerApi.ViewId.DOCS_IMAGES)
        .setMimeTypes("image/jpeg,image/png,image/webp")
        .setIncludeFolders(true);
      builder.addView(imageView).setTitle("Select a Scene Photo from Google Drive");
    } else {
      const audioView = new pickerApi.DocsView(pickerApi.ViewId.DOCS)
        .setMimeTypes("audio/mpeg,audio/wav,audio/x-wav,audio/ogg,audio/mp4,audio/aac,audio/flac,audio/webm")
        .setIncludeFolders(true);
      builder
        .addView(audioView)
        .addView(pickerApi.ViewId.DOCS)
        .setTitle("Select an Audio Track from Google Drive");
    }

    const picker = builder
      .setCallback((data: GooglePickerResponse) => {
        if (data.action === pickerApi.Action.PICKED && data.docs && data.docs.length > 0) {
          const doc = data.docs[0];
          resolve({
            id: doc.id,
            name: doc.name,
            mimeType: doc.mimeType || (mode === "image" ? "image/jpeg" : "audio/mpeg"),
            sizeBytes: doc.sizeBytes,
            url: doc.url,
          });
        } else if (data.action === pickerApi.Action.CANCEL) {
          resolve(null);
        }
      })
      .build();

    picker.setVisible(true);
  });
}

export async function downloadDriveFileAsLocalFile(
  picked: PickedDriveFile,
  accessToken: string
): Promise<File> {
  const res = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(picked.id)}?alt=media`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (res.status === 401) {
    throw Object.assign(new Error("Google Drive session expired. Please reconnect Google Drive and try again."), {
      code: "TOKEN_EXPIRED",
    });
  }

  if (!res.ok) {
    throw new Error(`Could not download "${picked.name}" from Google Drive (HTTP ${res.status}).`);
  }

  const blob = await res.blob();
  const resolvedType = blob.type || picked.mimeType || "application/octet-stream";
  return new File([blob], picked.name, { type: resolvedType });
}

export async function uploadBlobToGoogleDrive(
  blob: Blob,
  filename: string,
  mimeType: string,
  accessToken: string
): Promise<{ id: string; name: string }> {
  const metadata = {
    name: filename,
    mimeType,
  };

  const form = new FormData();
  form.append("metadata", new Blob([JSON.stringify(metadata)], { type: "application/json" }));
  form.append("file", blob, filename);

  const res = await fetch(
    "https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: form,
    }
  );

  if (res.status === 401) {
    throw Object.assign(new Error("Google Drive session expired. Please reconnect Google Drive and try again."), {
      code: "TOKEN_EXPIRED",
    });
  }

  if (!res.ok) {
    throw new Error(`Could not save "${filename}" to Google Drive (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { id?: string; name?: string };
  return {
    id: data.id || "",
    name: data.name || filename,
  };
}
