import React, { useEffect, useState } from "react";
import {
  Image,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
} from "react-native";
import { colors } from "./theme";
import { Icon } from "./ui";
import { isPdf, pdfPages } from "../lib/photos";

const previews = new Map<string, string[]>();

/** Pictures of a PDF receipt's pages (empty until rendered or if it can't be). */
export function usePdfPages(uri: string | null | undefined, maxPages = 5) {
  const pdf = isPdf(uri);
  const [pages, setPages] = useState<string[]>(
    (pdf && uri && previews.get(uri)) || [],
  );
  useEffect(() => {
    if (!pdf || !uri) {
      setPages([]);
      return;
    }
    const cached = previews.get(uri);
    if (cached) setPages(cached);
    let live = true;
    pdfPages(uri, maxPages).then((found) => {
      if (found.length) previews.set(uri, found);
      if (live) setPages(found);
    });
    return () => {
      live = false;
    };
  }, [uri, pdf, maxPages]);
  return pages;
}

/**
 * A receipt's picture: the photo or scan, or a document card for an
 * imported PDF (Uber, Amazon, airline emails and the like).
 */
export function ReceiptImage({
  uri,
  style,
  compact,
  name,
}: {
  uri: string;
  style?: StyleProp<ImageStyle>;
  compact?: boolean;
  name?: string | null;
}) {
  const pages = usePdfPages(uri, 1);
  if (isPdf(uri) && pages[0]) {
    return (
      <Image
        source={{ uri: pages[0] }}
        style={[style, { backgroundColor: "#fff" }]}
        resizeMode={compact ? "cover" : "contain"}
      />
    );
  }
  if (isPdf(uri)) {
    return (
      <View
        style={[
          style as object,
          {
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primarySoft,
          },
        ]}
      >
        <Icon
          name="document-text"
          size={compact ? 22 : 48}
          color={colors.primary}
        />
        {compact ? null : (
          <Text
            style={{
              color: colors.primary,
              fontWeight: "700",
              marginTop: 8,
              paddingHorizontal: 16,
              textAlign: "center",
            }}
            numberOfLines={2}
          >
            {name || "PDF receipt"}
          </Text>
        )}
      </View>
    );
  }
  return <Image source={{ uri }} style={style} resizeMode="contain" />;
}
