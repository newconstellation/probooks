import React from "react";
import {
  Image,
  Text,
  View,
  type ImageStyle,
  type StyleProp,
} from "react-native";
import { colors } from "./theme";
import { Icon } from "./ui";
import { isPdf } from "../lib/photos";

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
