import { NO_INFO, type PhotoInfo } from '@photo/doc';
import { describe, expect, it } from 'vitest';

import { readXmp } from '../../src/shared/lib/file-metadata';
import { besideOf, besideWith } from '../../src/shared/lib/xmp-beside';

const AT = new Date('2027-01-01T12:00:00Z');
const info = (of: Partial<PhotoInfo>): PhotoInfo => ({ ...NO_INFO, ...of });
const beside = (of: Partial<PhotoInfo>) => besideOf(info(of));

/** As Lightroom leaves one: develop settings as attributes, lists as elements. */
const LIGHTROOM = `<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>
<x:xmpmeta xmlns:x="adobe:ns:meta/" x:xmptk="Adobe XMP Core 7.0-c000 1.000000">
 <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">
  <rdf:Description rdf:about=""
    xmlns:xmp="http://ns.adobe.com/xap/1.0/"
    xmlns:crs="http://ns.adobe.com/camera-raw-settings/1.0/"
    xmlns:dc="http://purl.org/dc/elements/1.1/"
   xmp:Rating="4"
   xmp:MetadataDate="2026-05-01T10:00:00+09:00"
   crs:Exposure2012="+0.35"
   crs:HasSettings="True">
   <dc:subject>
    <rdf:Bag>
     <rdf:li>sea</rdf:li>
     <rdf:li>Tom &amp; Ann</rdf:li>
    </rdf:Bag>
   </dc:subject>
   <crs:ToneCurvePV2012>
    <rdf:Seq>
     <rdf:li>0, 0</rdf:li>
     <rdf:li>255, 255</rdf:li>
    </rdf:Seq>
   </crs:ToneCurvePV2012>
  </rdf:Description>
 </rdf:RDF>
</x:xmpmeta>
<?xpacket end="w"?>`;

describe('the .xmp beside a photo', () => {
  it('is made where there is none, with all that is said', () => {
    const made = besideWith(
      null,
      beside({
        rating: 3,
        label: 'red',
        title: 'The <pier>',
        keywords: ['sea', 'dusk'],
        taken: '2026-09-29T18:35:12',
        location: { latitude: 48.8584, longitude: -2.2945 },
      }),
      null,
      AT,
    );
    expect(made).toContain('<xmp:Rating>3</xmp:Rating>');
    expect(made).toContain('<xmp:Label>Red</xmp:Label>');
    expect(made).toContain(
      '<exif:DateTimeOriginal>2026-09-29T18:35:12</exif:DateTimeOriginal>',
    );
    expect(made).toContain(
      '<exif:GPSLatitude>48,51.504000N</exif:GPSLatitude>',
    );
    expect(made).toContain(
      '<exif:GPSLongitude>2,17.670000W</exif:GPSLongitude>',
    );
    expect(made).toContain('xmlns:exif="http://ns.adobe.com/exif/1.0/"');
    expect(readXmp(made ?? '')).toEqual({
      title: 'The <pier>',
      keywords: ['sea', 'dusk'],
    });
  });

  it('is not made of nothing', () => {
    expect(besideWith(null, beside({}), null, AT)).toBeNull();
    // A flag is this app's own.
    expect(besideWith(null, beside({ flag: 'pick' }), null, AT)).toBeNull();
  });

  it('keeps what another program wrote, and what isn’t said here', () => {
    const made =
      besideWith(LIGHTROOM, beside({ keywords: ['Sea', 'dusk'] }), null, AT) ??
      '';
    // Its stars, its settings, its keywords.
    expect(made).toContain('xmp:Rating="4"');
    expect(made).toContain('crs:Exposure2012="+0.35"');
    expect(made).toContain('<rdf:li>255, 255</rdf:li>');
    expect(readXmp(made).keywords).toEqual(['sea', 'Tom & Ann', 'dusk']);
    expect(made).toContain(
      '<xmp:MetadataDate>2027-01-01T12:00:00Z</xmp:MetadataDate>',
    );
    expect(made).not.toContain('2026-05-01');
  });

  it('changes only what was said since it was last written', () => {
    const first = beside({ rating: 2, keywords: ['sea', 'dusk'] });
    const one = besideWith(LIGHTROOM, first, null, AT) ?? '';
    expect(one).toContain('<xmp:Rating>2</xmp:Rating>');
    expect(one).not.toContain('xmp:Rating="4"');
    // Another program gives it a title; here a keyword goes.
    const theirs = one.replace(
      '</rdf:Description>',
      '<dc:title><rdf:Alt><rdf:li xml:lang="x-default">Theirs</rdf:li></rdf:Alt></dc:title></rdf:Description>',
    );
    const then = beside({ rating: 2, keywords: ['dusk'] });
    const two = besideWith(theirs, then, first, AT) ?? '';
    expect(readXmp(two)).toEqual({
      title: 'Theirs',
      keywords: ['Tom & Ann', 'dusk'],
    });
    // All of it taken back leaves what was theirs.
    const three = besideWith(two, beside({}), then, AT) ?? '';
    expect(readXmp(three)).toEqual({
      title: 'Theirs',
      keywords: ['Tom & Ann'],
    });
    expect(three).not.toContain('xmp:Rating');
    expect(three).toContain('crs:Exposure2012="+0.35"');
    expect(besideWith(three, beside({}), beside({}), AT)).toBeNull();
  });

  it('knows a space by another name, and leaves a file it can’t read', () => {
    const named = LIGHTROOM.replaceAll('xmp:Rating', 'xap:Rating').replace(
      'xmlns:xmp=',
      'xmlns:xap="http://ns.adobe.com/xap/1.0/" xmlns:xmp=',
    );
    const made = besideWith(named, beside({ rating: 1 }), null, AT) ?? '';
    expect(made).not.toContain('xap:Rating');
    expect(made).toContain('<xmp:Rating>1</xmp:Rating>');
    for (const broken of ['', 'no xml', '<x:xmpmeta><a></x:xmpmeta>']) {
      expect(besideWith(broken, beside({ rating: 1 }), null, AT)).toBeNull();
    }
  });

  it('leaves every other byte as it was', () => {
    const made = besideWith(LIGHTROOM, beside({ rating: 5 }), null, AT) ?? '';
    const back = made
      .replace(/ <xmp:Rating>5<\/xmp:Rating>/, '')
      .replace(/\s*<xmp:MetadataDate>[^<]*<\/xmp:MetadataDate>/, '');
    const less = LIGHTROOM.replace('\n   xmp:Rating="4"', '').replace(
      /\n {3}xmp:MetadataDate="[^"]*"/,
      '',
    );
    expect(back.replace(/\s+/g, ' ')).toBe(less.replace(/\s+/g, ' '));
  });
});
