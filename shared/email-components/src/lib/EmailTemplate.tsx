import { Container, Img, Section } from '@react-email/components';
import { CSSProperties } from 'react';

interface EmailTemplateProps {
  children: React.ReactNode;
}
export function EmailTemplate({ children }: EmailTemplateProps) {
  return <Container style={containerStyle}>{children}</Container>;
}

EmailTemplate.CompanyLogo = ({ src }: { src: string }) => {
  return (
    <Section style={logoSectionStyle}>
      {/* A real image, not a CSS background: Gmail and Outlook drop those. */}
      <Img src={src} alt="" height={100} style={companyLogoStyle} />
    </Section>
  );
};

const containerStyle: CSSProperties = {
  backgroundColor: '#fff',
  width: '100%',
  maxWidth: '500px',
  padding: '30px 20px',
  color: '#000',
};

const companyLogoStyle: CSSProperties = {
  display: 'block',
  height: 100,
  width: 'auto',
  maxWidth: '100%',
  marginLeft: 'auto',
  marginRight: 'auto',
};

const logoSectionStyle = {
  marginBottom: '15px',
};
